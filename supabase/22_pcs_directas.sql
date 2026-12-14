-- PCs conectadas para envío directo de videos desde TrustFarm Studio a TrustFarm Desktop.
create table if not exists public.farm_pcs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  nombre text not null,
  url text not null,
  token text not null,
  carpeta_base text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists farm_pcs_owner_idx on public.farm_pcs (owner_id, created_at desc);

alter table public.farm_pcs enable row level security;

drop policy if exists "farm_pcs_owner_all" on public.farm_pcs;
create policy "farm_pcs_owner_all"
  on public.farm_pcs
  for all
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);
