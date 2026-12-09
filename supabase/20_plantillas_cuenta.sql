-- 20 · Plantillas por cuenta (Editar → Crear por cuenta).
-- Cada cuenta de la granja guarda su plantilla: look de color, zoom, velocidad, gancho con IA, subtítulos,
-- marca de agua y caption con hashtags. La normaliza el servidor (app/lib/plantillas.ts); '{}' = por defecto.
alter table public.farm_accounts add column if not exists plantilla jsonb not null default '{}'::jsonb;
