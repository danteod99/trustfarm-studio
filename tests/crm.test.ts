import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  captionEntrega, cuentaParaVista, filtrarCuentas, handleDeNombre, normalizarEmail, puede, redesDeVista, refEntrega,
  rutaVideo, transicion, type CuentaMin,
} from '../app/lib/crm-core.ts'

const cuentas: CuentaMin[] = [
  { id: 'a', handle: 'maria.tt', network: 'tiktok', persona_id: 'p1' },
  { id: 'b', handle: 'maria.tt2', network: 'tiktok', persona_id: 'p1' },
  { id: 'c', handle: 'maria.ig', network: 'instagram', persona_id: 'p1' },
  { id: 'd', handle: 'otro', network: 'tiktok', persona_id: 'p2' },
  { id: 'e', handle: 'suelta', network: 'youtube', persona_id: null },
]

test('transicion: flujo normal subido → revisión → aprobado (crea entrega)', () => {
  assert.deepEqual(transicion('subiendo', 'subido'), { ok: true, estado: 'revision', cancelaEntrega: false, creaEntrega: false })
  assert.deepEqual(transicion('revision', 'aprobar'), { ok: true, estado: 'aprobado', cancelaEntrega: false, creaEntrega: true })
  assert.equal(transicion('subiendo', 'aprobar').ok, false)
  assert.equal(transicion('revision', 'subido').ok, false)
})

test('transicion: desaprobar y volver a revisión', () => {
  assert.deepEqual(transicion('revision', 'rechazar'), { ok: true, estado: 'rechazado', cancelaEntrega: false, creaEntrega: false })
  assert.deepEqual(transicion('rechazado', 'revisar'), { ok: true, estado: 'revision', cancelaEntrega: false, creaEntrega: false })
  assert.deepEqual(transicion('rechazado', 'aprobar'), { ok: true, estado: 'aprobado', cancelaEntrega: false, creaEntrega: true })
  assert.equal(transicion('rechazado', 'rechazar').ok, false)
  assert.equal(transicion('revision', 'revisar').ok, false)
})

test('transicion: aprobado solo se deshace si la granja no lo tomó', () => {
  assert.deepEqual(transicion('aprobado', 'rechazar', 'pending_pickup'), { ok: true, estado: 'rechazado', cancelaEntrega: true, creaEntrega: false })
  assert.equal(transicion('aprobado', 'rechazar', 'picked').ok, false)
  assert.equal(transicion('aprobado', 'rechazar', 'delivered').ok, false)
  assert.deepEqual(transicion('aprobado', 'rechazar', 'expired'), { ok: true, estado: 'rechazado', cancelaEntrega: false, creaEntrega: false })
  assert.equal(transicion('aprobado', 'aprobar', 'pending_pickup').ok, false)
  assert.equal(transicion('aprobado', 'aprobar', 'delivered').ok, false)
  // Reenvío si venció o falló
  assert.deepEqual(transicion('aprobado', 'aprobar', 'expired'), { ok: true, estado: 'aprobado', cancelaEntrega: false, creaEntrega: true })
  assert.deepEqual(transicion('aprobado', 'aprobar', 'failed'), { ok: true, estado: 'aprobado', cancelaEntrega: false, creaEntrega: true })
})

test('puede: el editor aprueba; solo el dueño maneja el equipo', () => {
  assert.equal(puede('editor', 'aprobar'), true)
  assert.equal(puede('editor', 'subir'), true)
  assert.equal(puede('editor', 'equipo'), false)
  assert.equal(puede('owner', 'equipo'), true)
})

test('cuentaParaVista: elegida > primera de la red > null', () => {
  assert.equal(cuentaParaVista('tiktok', cuentas, 'p1', ['b'])?.handle, 'maria.tt2')
  assert.equal(cuentaParaVista('tiktok', cuentas, 'p1', [])?.handle, 'maria.tt')
  assert.equal(cuentaParaVista('facebook', cuentas, 'p1', ['a']), null)
  assert.equal(cuentaParaVista('youtube', cuentas, null, ['e']), null) // sin persona no toma cuentas sueltas
})

test('redesDeVista: solo las redes de la persona; si no tiene, todas', () => {
  assert.deepEqual(redesDeVista(cuentas, 'p1'), ['tiktok', 'instagram'])
  assert.deepEqual(redesDeVista(cuentas, 'p3'), ['tiktok', 'instagram', 'facebook', 'youtube'])
  assert.deepEqual(redesDeVista(cuentas, null), ['tiktok', 'instagram', 'facebook', 'youtube'])
})

test('filtrarCuentas: descarta cuentas de otra persona, repetidas y basura', () => {
  assert.deepEqual(filtrarCuentas(['a', 'd', 'a', 'c', 5, 'zz'], cuentas, 'p1'), ['a', 'c'])
  assert.deepEqual(filtrarCuentas('a', cuentas, 'p1'), [])
})

test('utilidades: email, rutas, refs, handle de muestra, caption', () => {
  assert.equal(normalizarEmail('  Editor@Mail.COM '), 'editor@mail.com')
  assert.equal(normalizarEmail('no-es-correo'), null)
  assert.equal(rutaVideo('u1', 'v1', 'video/quicktime'), 'editor/u1/v1.mov')
  assert.equal(rutaVideo('u1', 'v1', 'raro'), 'editor/u1/v1.mp4')
  assert.equal(refEntrega('v1', 2), 'crm-v1-2')
  assert.equal(handleDeNombre('María Fitness'), 'maria.fitness')
  assert.equal(handleDeNombre('!!!'), 'tu.cuenta')
  assert.equal(captionEntrega('Título', '  '), 'Título')
  assert.equal(captionEntrega('Título', 'Hola #a'), 'Hola #a')
})
