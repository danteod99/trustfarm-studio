-- Créditos ×10: la unidad pasa de 1 crédito = US$0.10 a US$1 = 100 créditos (1 crédito = US$0.01).
-- Nadie gana ni pierde valor: cada saldo, cobro guardado, tope e historial se multiplica por 10 en UNA transacción.
-- Lo aplica Dante a mano en el SQL Editor (proyecto compartido jlxaubqvgjahcsnotvih), SIGUIENDO EL PLAN DEL PR:
--   1) sin generaciones en curso y con el reloj de la Mac mini detenido, 2) DESPUÉS de que el código nuevo esté en
--   producción (ese código no cobra ni abona hasta ver la marca de esta migración), 3) luego se reactiva el reloj.
-- Protegida contra doble ejecución: deja la marca en ai_creditos_unidad (creditos_por_usd = 100) y, si ya está,
-- no toca nada. Las tablas/columnas opcionales (cajas, IA de cajas, bucles, clip_jobs) se convierten solo si existen.
--
-- Qué convierte (×10):
--   ai_wallets.credits                       saldos vivos
--   ai_ledger.delta, balance_after           historial completo (para que el historial del cliente y los reportes
--                                            cuadren con el saldo nuevo: "+1000 compra · saldo 1000", no "+100 · 1000")
--   ai_generations.cost_credits              las cobradas o terminadas: un reembolso de un trabajo en curso devuelve
--                                            cost_credits, así que debe estar en la misma unidad que el saldo; y el
--                                            tope diario de cajas suma cost_credits de hoy
--   tool_runs.credits                        vueltas de bucles ya cobradas (el reembolso usa esta columna)
--   clip_jobs.options.cobro.creditos         solo trabajos de TrustFarm (options.origen = 'trustfarm'); los de
--                                            TrustMind usan otros créditos y no se tocan
--   cajas.tope_diario, tope_diario_ia        topes configurados (+ default 100 → 1000; tope_diario_ia hasta 100000)
--   cajas.ia_fraccion_micro                  fracción acumulada/debida en millonésimas de crédito
--   caja_ia_consumo.creditos_micro           consumo por día (los topes de hoy y las alertas comparan con esto)
-- No cambia: montos en dólares (meta.amount_usd), costo_microusd, solicitudes ni nada de TrustMind (smm_*).
begin;

create table if not exists ai_creditos_unidad (
  id               integer primary key default 1 check (id = 1),
  creditos_por_usd integer not null,
  aplicada_en      timestamptz not null default now()
);
comment on table ai_creditos_unidad is 'trustfarm-studio: unidad de créditos vigente (la web no cobra si no coincide con el código)';
alter table ai_creditos_unidad enable row level security; -- sin políticas: solo service_role
revoke all on ai_creditos_unidad from anon, authenticated;

do $$
declare
  n bigint;
  r record;
begin
  if exists (select 1 from ai_creditos_unidad where id = 1 and creditos_por_usd = 100) then
    raise notice 'creditos_x10: ya estaba aplicada; no se cambió nada.';
    return;
  end if;

  -- Nadie mueve saldos mientras convertimos (los cobros/abonos concurrentes esperan al commit).
  lock table ai_wallets, ai_ledger, ai_generations in share row exclusive mode;

  -- Desbordes: integer llega a 2.147.483.647.
  if exists (select 1 from ai_wallets where credits > 214748364)
     or exists (select 1 from ai_ledger where abs(delta) > 214748364 or abs(coalesce(balance_after, 0)) > 214748364) then
    raise exception 'creditos_x10: hay montos que se desbordarían al multiplicar por 10. Revisar a mano.';
  end if;

  update ai_wallets set credits = credits * 10, updated_at = now() where credits <> 0;
  get diagnostics n = row_count; raise notice 'ai_wallets: % saldos', n;

  update ai_ledger set delta = delta * 10, balance_after = balance_after * 10;
  get diagnostics n = row_count; raise notice 'ai_ledger: % movimientos', n;

  update ai_generations set cost_credits = cost_credits * 10
   where cost_credits > 0 and (charged or status in ('done', 'failed'));
  get diagnostics n = row_count; raise notice 'ai_generations: % filas', n;

  if to_regclass('public.tool_runs') is not null then
    update tool_runs t set credits = t.credits * 10
     where t.credits > 0
       and exists (select 1 from ai_ledger l where l.ref = t.cobro_ref and l.user_id = t.owner and l.delta < 0);
    get diagnostics n = row_count; raise notice 'tool_runs: % vueltas', n;
  end if;

  if to_regclass('public.clip_jobs') is not null then
    update clip_jobs
       set options = jsonb_set(options, '{cobro,creditos}', to_jsonb(((options #>> '{cobro,creditos}')::numeric * 10)::integer))
     where options ->> 'origen' = 'trustfarm'
       and jsonb_typeof(options #> '{cobro,creditos}') = 'number';
    get diagnostics n = row_count; raise notice 'clip_jobs: % trabajos con cobro', n;
  end if;

  if to_regclass('public.cajas') is not null then
    if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'cajas' and column_name = 'tope_diario') then
      alter table cajas alter column tope_diario set default 1000;
      update cajas set tope_diario = tope_diario * 10;
      get diagnostics n = row_count; raise notice 'cajas.tope_diario: % cajas', n;
    end if;
    if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'cajas' and column_name = 'tope_diario_ia') then
      for r in
        select conname from pg_constraint
         where conrelid = 'public.cajas'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%tope_diario_ia%'
      loop
        execute format('alter table cajas drop constraint %I', r.conname);
      end loop;
      update cajas set tope_diario_ia = tope_diario_ia * 10;
      alter table cajas alter column tope_diario_ia set default 1000;
      alter table cajas add constraint cajas_tope_diario_ia_check check (tope_diario_ia between 0 and 100000);
      raise notice 'cajas.tope_diario_ia convertido';
    end if;
    if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'cajas' and column_name = 'ia_fraccion_micro') then
      update cajas set ia_fraccion_micro = ia_fraccion_micro * 10 where ia_fraccion_micro <> 0;
    end if;
  end if;

  if to_regclass('public.caja_ia_consumo') is not null then
    update caja_ia_consumo set creditos_micro = creditos_micro * 10 where creditos_micro <> 0;
    get diagnostics n = row_count; raise notice 'caja_ia_consumo: % filas', n;
  end if;

  insert into ai_creditos_unidad (id, creditos_por_usd, aplicada_en) values (1, 100, now())
  on conflict (id) do update set creditos_por_usd = 100, aplicada_en = now();
  raise notice 'creditos_x10: listo. US$1 = 100 créditos.';
end
$$;

commit;

-- Comprobación (después del commit):
--   select * from ai_creditos_unidad;                                    -- 1 fila: 100
--   select sum(credits) from ai_wallets;                                 -- 10 veces lo de antes
--   select reason, delta, balance_after, created_at from ai_ledger order by id desc limit 10;
