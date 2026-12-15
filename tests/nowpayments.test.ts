import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import {
  estadoPorPago, firmaIpn, firmaIpnValida, montoCoincide, nuevoOrderId, ordenarClaves, refCripto,
} from '../app/lib/nowpayments-core.ts'

const SECRETO = 'secreto-de-prueba'

test('ordenarClaves: ordena recursivamente y conserva el orden de los arrays', () => {
  const v = { b: 1, a: { d: [{ z: 1, y: 2 }], c: null } }
  assert.equal(JSON.stringify(ordenarClaves(v)), '{"a":{"c":null,"d":[{"y":2,"z":1}]},"b":1}')
})

test('firmaIpn = HMAC-SHA512 del JSON con claves ordenadas', () => {
  const cuerpo = { payment_status: 'finished', order_id: 'tf-x', price_amount: 10, fee: { currency: 'btc', depositFee: 0 } }
  const esperado = createHmac('sha512', SECRETO)
    .update('{"fee":{"currency":"btc","depositFee":0},"order_id":"tf-x","payment_status":"finished","price_amount":10}')
    .digest('hex')
  assert.equal(firmaIpn(cuerpo, SECRETO), esperado)
})

test('firmaIpnValida: acepta la buena (sin importar el orden de las claves) y falla cerrado', () => {
  const cuerpo = { order_id: 'tf-x', payment_status: 'finished', price_amount: 25 }
  const firma = firmaIpn(cuerpo, SECRETO)
  assert.equal(firmaIpnValida({ price_amount: 25, payment_status: 'finished', order_id: 'tf-x' }, firma, SECRETO), true)
  assert.equal(firmaIpnValida(cuerpo, firma.toUpperCase(), SECRETO), true)
  assert.equal(firmaIpnValida({ ...cuerpo, price_amount: 1 }, firma, SECRETO), false)
  assert.equal(firmaIpnValida(cuerpo, firma, 'otro'), false)
  assert.equal(firmaIpnValida(cuerpo, firma.slice(0, -2), SECRETO), false)
  assert.equal(firmaIpnValida(cuerpo, null, SECRETO), false)
  assert.equal(firmaIpnValida(cuerpo, firma, undefined), false)
  assert.equal(firmaIpnValida(cuerpo, firma, ''), false)
  assert.equal(firmaIpnValida([cuerpo], firma, SECRETO), false)
})

test('montoCoincide: al centavo, número o texto', () => {
  assert.equal(montoCoincide(25, 25), true)
  assert.equal(montoCoincide('25.00', 25), true)
  assert.equal(montoCoincide(24.99, 25), false)
  assert.equal(montoCoincide(undefined, 25), false)
  assert.equal(montoCoincide('abc', 25), false)
})

test('estadoPorPago', () => {
  assert.equal(estadoPorPago('waiting'), 'pendiente')
  assert.equal(estadoPorPago('partially_paid'), 'pendiente')
  assert.equal(estadoPorPago('expired'), 'fallida')
  assert.equal(estadoPorPago('finished'), null)
  assert.equal(estadoPorPago('raro'), null)
})

test('nuevoOrderId: único y con el tipo', () => {
  const a = nuevoOrderId('creditos'), b = nuevoOrderId('creditos')
  assert.match(a, /^tf-creditos-[a-z0-9]+-[0-9a-f]{12}$/)
  assert.notEqual(a, b)
  assert.equal(refCripto('tf-x'), 'nowpayments:tf-x')
})
