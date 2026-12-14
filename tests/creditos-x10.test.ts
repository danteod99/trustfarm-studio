// Reescalado de créditos ×10 (US$1 = 100 créditos): mismo valor en dólares que antes, números 10 veces más grandes.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { CREDITOS_POR_USD, MODELS, PACKS, PACK_PRUEBA, PLAN, creditCost, type GenOptions } from '../app/lib/catalog.ts'
import { EDITAR_PRECIOS } from '../app/lib/editar.ts'
import { EN_VIVO_CREDITOS } from '../app/lib/en-vivo.ts'

test('unidad: US$1 = 100 créditos en el paquete Inicial, la oferta y la base de los paquetes', () => {
  assert.equal(CREDITOS_POR_USD, 100)
  assert.deepEqual(PACKS.map((p) => [p.id, p.credits, p.priceUsd]), [
    ['inicial', 1000, 10], ['creador', 2750, 25], ['estudio', 6000, 50], ['agencia', 13000, 100],
  ])
  assert.deepEqual([PACK_PRUEBA.credits, PACK_PRUEBA.priceUsd], [100, 1])
  assert.deepEqual([PLAN.credits, PLAN.priceUsd], [2600, 20])
})

// Precio en créditos VIEJOS (1 = US$0.10) de cada combinación, tal como cobraba main antes del cambio.
const VIEJO: Array<[string, GenOptions, number]> = [
  ['nano-banana-2', { aspect: '1:1' }, 3], ['nano-banana-pro', { aspect: '1:1' }, 4], ['qwen-image', { aspect: '1:1' }, 1],
  ['z-image', { aspect: '1:1' }, 1], ['qwen-image-pro', { aspect: '1:1' }, 4],
  ['veo-lite', { aspect: '9:16', duration: 4, resolution: '720p' }, 6], ['veo-lite', { aspect: '9:16', duration: 6, resolution: '720p' }, 9],
  ['veo-lite', { aspect: '9:16', duration: 8, resolution: '720p' }, 12], ['veo-lite', { aspect: '9:16', duration: 8, resolution: '1080p' }, 18],
  ['veo-fast', { aspect: '9:16', duration: 4, resolution: '720p' }, 9], ['veo-fast', { aspect: '9:16', duration: 8, resolution: '720p' }, 18],
  ['veo-fast', { aspect: '9:16', duration: 8, resolution: '1080p' }, 22],
  ['wan-14b', { aspect: '9:16', duration: 5, resolution: '480p' }, 6], ['wan-14b', { aspect: '9:16', duration: 5, resolution: '720p' }, 10],
  ['wan-22', { aspect: '9:16', duration: 5, resolution: '480p' }, 6], ['wan-22', { aspect: '9:16', duration: 5, resolution: '720p' }, 10],
  ['ltx-25', { aspect: '9:16', duration: 5, resolution: '720p' }, 10], ['ltx-25', { aspect: '9:16', duration: 8, resolution: '720p' }, 16],
  ['ltx-25', { aspect: '9:16', duration: 5, resolution: '1080p' }, 15], ['ltx-25', { aspect: '9:16', duration: 8, resolution: '1080p' }, 24],
]

test('creditCost: cada precio es exactamente 10 veces el viejo (mismo valor en dólares)', () => {
  for (const [id, o, viejo] of VIEJO) {
    const m = MODELS.find((x) => x.id === id)!
    assert.equal(creditCost(m, o), viejo * 10, `${id} ${JSON.stringify(o)}`)
  }
})

test('creditCost: el único caso con medio crédito por segundo redondea hacia arriba al crédito (US$0.01)', () => {
  // Trust Cine 720p 6 s: 22.5 × 6 = 135 exacto. Antes ceil(13.5) = 14 viejos = US$1.40; ahora US$1.35.
  const cine = MODELS.find((x) => x.id === 'veo-fast')!
  assert.equal(creditCost(cine, { aspect: '9:16', duration: 6, resolution: '720p' }), 135)
  for (const m of MODELS) {
    for (const r of m.resolutions ?? []) for (const d of m.durations ?? []) {
      const c = creditCost(m, { aspect: m.aspects[0], duration: d, resolution: r })
      assert.ok(Number.isInteger(c) && c > 0, `${m.id} ${r} ${d}s → ${c}`)
    }
  }
})

test('herramientas: precios de /editar y en vivo ×10', () => {
  assert.deepEqual({ ...EDITAR_PRECIOS }, {
    transcripcion: 30, retomas: 50, detectarSubs: 10, clips: 50, clipsVariacion: 80, perfil: 30, perfilVariacion: 50,
    descargar: 10, descargarVariacion: 30, directorAnalizar: 20, variacionesNube: 10,
  })
  assert.equal(EN_VIVO_CREDITOS, 20)
})

const SQL = readFileSync(new URL('../supabase/18_creditos_x10.sql', import.meta.url), 'utf8')

test('18_creditos_x10.sql: una transacción, marca anti doble ejecución y bloqueo de saldos', () => {
  assert.match(SQL, /^begin;/m)
  assert.match(SQL, /^commit;/m)
  assert.match(SQL, /create table if not exists ai_creditos_unidad/)
  assert.match(SQL, /if exists \(select 1 from ai_creditos_unidad where id = 1 and creditos_por_usd = 100\) then[\s\S]*?return;/)
  assert.match(SQL, /lock table ai_wallets, ai_ledger, ai_generations in share row exclusive mode/)
  assert.match(SQL, /insert into ai_creditos_unidad \(id, creditos_por_usd, aplicada_en\) values \(1, 100, now\(\)\)/)
})

test('18_creditos_x10.sql: multiplica saldos, historial, cobros guardados, topes y consumo IA', () => {
  for (const re of [
    /update ai_wallets set credits = credits \* 10/,
    /update ai_ledger set delta = delta \* 10, balance_after = balance_after \* 10/,
    /update ai_generations set cost_credits = cost_credits \* 10\s+where cost_credits > 0 and \(charged or status in \('done', 'failed'\)\)/,
    /update tool_runs t set credits = t\.credits \* 10/,
    /where options ->> 'origen' = 'trustfarm'/,
    /update cajas set tope_diario = tope_diario \* 10/,
    /update cajas set tope_diario_ia = tope_diario_ia \* 10/,
    /check \(tope_diario_ia between 0 and 100000\)/,
    /update cajas set ia_fraccion_micro = ia_fraccion_micro \* 10/,
    /update caja_ia_consumo set creditos_micro = creditos_micro \* 10/,
  ]) assert.match(SQL, re)
  assert.doesNotMatch(SQL, /costo_microusd\s*=\s*costo_microusd \*/, 'los dólares no se tocan')
  assert.doesNotMatch(SQL, /update\s+smm_/i, 'nada de TrustMind')
})
