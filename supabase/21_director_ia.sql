-- 21 · Director IA: proyectos de recreación/guion a partir de un video de referencia (TikTok, Instagram o MP4 subido).
-- Guarda la referencia, el análisis de Gemini, la Biblia editable y cada escena con sus IDs de generación (imagen y video).
-- Idempotente. Pegar en el SQL Editor de Supabase (jlxaubqvgjahcsnotvih).

begin;

create table if not exists public.ai_director_projects (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  titulo      text not null default '' check (char_length(titulo) <= 160),
  fuente      jsonb not null default '{}'::jsonb,    -- { tipo: 'descarga'|'subida'|'idea', url?, red?, job_id?, clip_index?, storage_path?, caption? }
  config      jsonb not null default '{}'::jsonb,    -- { adaptacion, aspecto, idioma, modo, con_dialogo, character_id?, style_id? }
  analisis    jsonb not null default '{}'::jsonb,    -- resumen, gancho, estructura, estilo_visual, iluminacion, ritmo, audio_original
  biblia      jsonb not null default '{}'::jsonb,    -- personaje, escenario, estilo, objetos_clave, realismo, negativos
  escenas     jsonb not null default '[]'::jsonb,    -- [{ numero, titulo, resumen_es, duracion_seg, frase_hook, prompt_imagen, prompt_video, dialogo, continuidad, image_generation_id?, video_generation_id?, custom_image_path? }]
  status      text not null default 'listo' check (status in ('analizando', 'listo', 'error')),
  error       text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists ai_director_projects_user_idx
  on public.ai_director_projects (user_id, created_at desc);

alter table public.ai_director_projects enable row level security;

drop policy if exists ai_director_projects_own_select on public.ai_director_projects;
create policy ai_director_projects_own_select
  on public.ai_director_projects for select
  using (auth.uid() = user_id);

drop policy if exists ai_director_projects_own_insert on public.ai_director_projects;
create policy ai_director_projects_own_insert
  on public.ai_director_projects for insert
  with check (auth.uid() = user_id);

drop policy if exists ai_director_projects_own_update on public.ai_director_projects;
create policy ai_director_projects_own_update
  on public.ai_director_projects for update
  using (auth.uid() = user_id);

drop policy if exists ai_director_projects_own_delete on public.ai_director_projects;
create policy ai_director_projects_own_delete
  on public.ai_director_projects for delete
  using (auth.uid() = user_id);

commit;
