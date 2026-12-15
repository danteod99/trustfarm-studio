-- 23 · Pagos con cripto (NOWPayments): una fila por factura (invoice) creada desde /creditos.
-- El precio, los créditos y el tipo se fijan aquí al crear la orden (del catálogo del servidor); el webhook IPN
-- entrega SOLO lo guardado en la fila y pasa el estado a 'entregada' con un update condicional (idempotente).
-- Idempotente. Pegar en el SQL Editor de Supabase (jlxaubqvgjahcsnotvih).

begin;

create table if not exists public.ai_cripto_ordenes (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references auth.users(id) on delete cascade,
  order_id        text not null unique,                   -- lo mandamos a NOWPayments y vuelve en el IPN
  tipo            text not null check (tipo in ('creditos', 'pro30')),
  pack_id         text,                                   -- id del paquete (tipo creditos)
  creditos        integer not null default 0 check (creditos >= 0),
  monto_usd       numeric(10, 2) not null check (monto_usd > 0),
  estado          text not null default 'creada'
                  check (estado in ('creada', 'pendiente', 'entregando', 'entregada', 'fallida', 'revisar')),
  invoice_id      text,
  payment_id      text,
  payment_status  text,                                   -- último payment_status recibido por IPN
  meta            jsonb not null default '{}'::jsonb,     -- datos del navegador (pixel), moneda pagada, etc.
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  entregada_at    timestamptz
);

create index if not exists ai_cripto_ordenes_user_idx on public.ai_cripto_ordenes (user_id, created_at desc);
create index if not exists ai_cripto_ordenes_estado_idx on public.ai_cripto_ordenes (estado, created_at desc);

-- Solo el servidor (service role) escribe. El usuario puede ver sus propias órdenes.
alter table public.ai_cripto_ordenes enable row level security;

drop policy if exists ai_cripto_ordenes_own_select on public.ai_cripto_ordenes;
create policy ai_cripto_ordenes_own_select
  on public.ai_cripto_ordenes for select
  using (auth.uid() = user_id);

commit;
