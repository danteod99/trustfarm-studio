-- CRM de videos (editor → granja): personas con sus cuentas, equipo (editores invitados) y videos con revisión.
-- Flujo: el editor sube un video en Studio para una persona → lo revisa en la vista previa (TikTok/IG/FB/Shorts) →
-- lo aprueba → se crea una entrega en tool_deliveries que TrustFarm Desktop (sesión del DUEÑO) recoge a la carpeta
-- del bucle de publicación asignado a esa persona.
-- Cada persona tiene un «bucle web» propio en tool_loops (tool = 'editor', status = 'paused'): nunca corre en el tick,
-- solo sirve para que el desktop agrupe y enrute las entregas por persona (webLoopIds del bucle local).
-- Idempotente. Va al Supabase compartido (jlxaubqvgjahcsnotvih): pegar en el SQL Editor. Requiere 08 y 13 aplicados.
begin;

-- ───────── Personas (una persona = un set de cuentas: TikTok, Instagram, Facebook, YouTube Shorts) ─────────
create table if not exists farm_personas (
  id         uuid primary key default gen_random_uuid(),
  owner      uuid not null references auth.users(id) on delete cascade,
  name       text not null check (char_length(name) between 1 and 60),
  notes      text not null default '' check (char_length(notes) <= 500),
  loop_id    uuid references tool_loops(id) on delete set null,   -- bucle web 'editor' (se crea al primer envío)
  created_at timestamptz not null default now()
);
create index if not exists farm_personas_owner_idx on farm_personas (owner, created_at);
create unique index if not exists farm_personas_owner_name_uidx on farm_personas (owner, lower(name));

alter table farm_accounts add column if not exists persona_id uuid references farm_personas(id) on delete set null;
create index if not exists farm_accounts_persona_idx on farm_accounts (persona_id);

-- ───────── Equipo: el dueño invita editores por correo; al entrar con ese correo quedan activos ─────────
create table if not exists farm_team (
  id          uuid primary key default gen_random_uuid(),
  owner       uuid not null references auth.users(id) on delete cascade,
  email       text not null check (email = lower(email) and char_length(email) between 3 and 200),
  member_id   uuid references auth.users(id) on delete cascade,
  role        text not null default 'editor' check (role in ('editor')),
  status      text not null default 'invited' check (status in ('invited', 'active')),
  created_at  timestamptz not null default now(),
  accepted_at timestamptz
);
create unique index if not exists farm_team_owner_email_uidx on farm_team (owner, email);
create index if not exists farm_team_member_idx on farm_team (member_id) where member_id is not null;
create index if not exists farm_team_email_idx on farm_team (email) where status = 'invited';

-- ───────── Videos del editor ─────────
create table if not exists editor_videos (
  id             uuid primary key default gen_random_uuid(),
  owner          uuid not null references auth.users(id) on delete cascade,   -- dueño de la granja (espacio)
  uploaded_by    uuid references auth.users(id) on delete set null,
  uploader_email text not null default '',
  persona_id     uuid references farm_personas(id) on delete set null,
  account_ids    uuid[] not null default '{}',                                -- cuentas de la persona a las que va
  titulo         text not null default '' check (char_length(titulo) <= 120),
  caption        text not null default '' check (char_length(caption) <= 2200),
  storage_path   text not null,                                               -- bucket `clips`: editor/<owner>/<id>.<ext>
  content_type   text not null default 'video/mp4',
  bytes          bigint,
  status         text not null default 'subiendo' check (status in ('subiendo', 'revision', 'aprobado', 'rechazado')),
  review_note    text not null default '' check (char_length(review_note) <= 500),
  reviewed_by    uuid references auth.users(id) on delete set null,
  reviewer_email text not null default '',
  reviewed_at    timestamptz,
  delivery_id    uuid references tool_deliveries(id) on delete set null,
  envios         integer not null default 0,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index if not exists editor_videos_owner_idx on editor_videos (owner, status, created_at desc);
create index if not exists editor_videos_persona_idx on editor_videos (persona_id);

-- ───────── tool_loops acepta el bucle 'editor' y el tick nunca lo reclama ─────────
alter table tool_loops drop constraint if exists tool_loops_tool_check;
alter table tool_loops add constraint tool_loops_tool_check check (tool in ('multiclip', 'perfil', 'editor'));

create or replace function public.tool_claim_due_loops(p_limit integer default 10)
returns setof tool_loops
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  return query
  with due as (
    select id from tool_loops
     where status = 'active' and next_run_at <= now() and tool <> 'editor'
     order by next_run_at
     limit greatest(1, least(p_limit, 50))
     for update skip locked
  )
  update tool_loops l
     set next_run_at = now() + interval '10 minutes', updated_at = now()
    from due
   where l.id = due.id
  returning l.*;
end;
$$;
revoke all on function public.tool_claim_due_loops(integer) from public, anon, authenticated;
grant execute on function public.tool_claim_due_loops(integer) to service_role;

-- ───────── RLS: lectura para dueño (y miembros activos); escribe solo el servidor (service role) ─────────
alter table farm_personas enable row level security;
alter table farm_team     enable row level security;
alter table editor_videos enable row level security;

drop policy if exists farm_personas_read on farm_personas;
create policy farm_personas_read on farm_personas for select using (
  auth.uid() = owner or exists (select 1 from farm_team t where t.owner = farm_personas.owner and t.member_id = auth.uid() and t.status = 'active')
);
drop policy if exists farm_team_read on farm_team;
create policy farm_team_read on farm_team for select using (auth.uid() = owner or auth.uid() = member_id);
drop policy if exists editor_videos_read on editor_videos;
create policy editor_videos_read on editor_videos for select using (
  auth.uid() = owner or exists (select 1 from farm_team t where t.owner = editor_videos.owner and t.member_id = auth.uid() and t.status = 'active')
);

revoke all on farm_personas, farm_team, editor_videos from anon;
grant select on farm_personas, farm_team, editor_videos to authenticated;
grant all on farm_personas, farm_team, editor_videos to service_role;

commit;
