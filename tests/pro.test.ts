import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  PRO_CREDITOS, activarPro, periodoActual, periodosPendientes, proActivo, quitarPro, readPro, refCreditosPro, sumarMeses,
} from '../app/lib/pro-core.ts'

const d = (s: string) => new Date(s)

test('PRO_CREDITOS = créditos del Plan mensual', () => {
  assert.equal(PRO_CREDITOS, 2600)
})

test('readPro: tolera basura y completa acreditado', () => {
  assert.equal(readPro(null), null)
  assert.equal(readPro({}), null)
  assert.equal(readPro({ studio_pro: { hasta: null } }), null)
  assert.deepEqual(readPro({ studio_pro: { desde: '2026-12-01T00:00:00Z' } }), { desde: '2026-12-01T00:00:00Z', hasta: null, por: '', acreditado: -1 })
})

test('proActivo: sin vencimiento, vencido y futuro', () => {
  const base = { desde: '2026-12-01T00:00:00Z', por: 'a', acreditado: 0 }
  assert.equal(proActivo({ ...base, hasta: null }, d('2030-01-01')), true)
  assert.equal(proActivo({ ...base, hasta: '2027-01-01T00:00:00Z' }, d('2026-12-31')), true)
  assert.equal(proActivo({ ...base, hasta: '2027-01-01T00:00:00Z' }, d('2027-01-01T00:00:01Z')), false)
  assert.equal(proActivo({ ...base, hasta: null }, d('2026-11-30')), false)
  assert.equal(proActivo(null), false)
})

test('sumarMeses: fin de mes no se desborda', () => {
  assert.equal(sumarMeses(d('2027-01-31T10:00:00Z'), 1).toISOString(), '2027-02-28T10:00:00.000Z')
  assert.equal(sumarMeses(d('2027-12-15T00:00:00Z'), 1).toISOString(), '2028-01-15T00:00:00.000Z')
  assert.equal(sumarMeses(d('2027-03-31T00:00:00Z'), 12).toISOString(), '2028-03-31T00:00:00.000Z')
})

test('periodoActual: cambia en el aniversario mensual', () => {
  const desde = '2026-12-09T15:00:00Z'
  assert.equal(periodoActual(desde, d('2026-12-09T15:00:00Z')), 0)
  assert.equal(periodoActual(desde, d('2027-01-09T14:59:59Z')), 0)
  assert.equal(periodoActual(desde, d('2027-01-09T15:00:00Z')), 1)
  assert.equal(periodoActual(desde, d('2027-12-25T00:00:00Z')), 12)
  assert.equal(periodoActual(desde, d('2026-12-01T00:00:00Z')), -1)
})

test('periodosPendientes: acredita lo que falta, con tope, y nada si venció', () => {
  const pro = { desde: '2026-12-09T15:00:00Z', hasta: null, por: 'a', acreditado: -1 }
  assert.deepEqual(periodosPendientes(pro, d('2026-12-10')), [0])
  assert.deepEqual(periodosPendientes({ ...pro, acreditado: 0 }, d('2026-12-20')), [])
  assert.deepEqual(periodosPendientes({ ...pro, acreditado: 0 }, d('2027-03-10')), [1, 2, 3])
  assert.equal(periodosPendientes(pro, d('2029-12-10')).length, 12) // tope de 12 meses atrasados
  assert.deepEqual(periodosPendientes({ ...pro, hasta: '2027-01-01T00:00:00Z', acreditado: 0 }, d('2027-02-10')), [])
})

test('activarPro: nuevo empieza hoy; activo se extiende desde su fin y conserva créditos', () => {
  const now = d('2026-12-09T15:00:00Z')
  const nuevo = activarPro(null, 1, 'admin@x', now)
  assert.deepEqual(nuevo, { desde: now.toISOString(), hasta: '2027-01-09T15:00:00.000Z', por: 'admin@x', acreditado: -1 })
  const ext = activarPro({ ...nuevo, acreditado: 0 }, 3, 'admin@x', d('2026-12-20T00:00:00Z'))
  assert.equal(ext.desde, nuevo.desde)
  assert.equal(ext.hasta, '2027-04-09T15:00:00.000Z')
  assert.equal(ext.acreditado, 0)
  assert.equal(activarPro(nuevo, null, 'a', now).hasta, null)
  // Vencido: vuelve a empezar (y vuelve a acreditar desde el mes 0 con otra referencia)
  const reactivado = activarPro({ ...nuevo, acreditado: 0 }, 1, 'a', d('2027-03-01T00:00:00Z'))
  assert.equal(reactivado.desde, '2027-03-01T00:00:00.000Z')
  assert.equal(reactivado.acreditado, -1)
  assert.notEqual(refCreditosPro('u', reactivado.desde, 0), refCreditosPro('u', nuevo.desde, 0))
})

test('quitarPro: vence ahora', () => {
  const now = d('2026-12-20T00:00:00Z')
  const p = quitarPro({ desde: '2026-12-09T15:00:00Z', hasta: null, por: 'a', acreditado: 0 }, 'b', now)
  assert.equal(proActivo(p, d('2026-12-20T00:00:01Z')), false)
  assert.equal(p.por, 'b')
})
