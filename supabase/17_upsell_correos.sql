-- Secuencia de correos de upsell tras la oferta de $1 (app/lib/upsell.ts, cron /api/cron/upsell).
-- Una fila por usuario y paso; 'baja' = el usuario pidió no recibir más.
create table if not exists upsell_envios (
  id         bigserial primary key,
  user_id    uuid not null references auth.users(id) on delete cascade,
  paso       text not null,                       -- d0 | d1 | d3 | d7 | baja
  estado     text not null default 'enviado',     -- enviado | omitido | baja
  created_at timestamptz not null default now(),
  unique (user_id, paso)
);
alter table upsell_envios enable row level security; -- sin políticas: solo service role
