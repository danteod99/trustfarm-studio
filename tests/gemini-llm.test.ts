import { test, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { geminiComoAnthropic, geminiJson, limpiarSchemaGemini } from '../app/lib/gemini-llm.ts'

const fetchReal = globalThis.fetch
afterEach(() => { globalThis.fetch = fetchReal })

test('limpiarSchemaGemini: quita additionalProperties recursivamente', () => {
  const limpio = limpiarSchemaGemini({
    type: 'object',
    additionalProperties: false,
    properties: {
      cortes: {
        type: 'array',
        items: { type: 'object', additionalProperties: false, properties: { desde: { type: 'integer' } } },
      },
    },
  }) as Record<string, unknown>

  assert.equal('additionalProperties' in limpio, false)
  const items = ((limpio.properties as Record<string, Record<string, unknown>>).cortes.items) as Record<string, unknown>
  assert.equal('additionalProperties' in items, false)
  assert.deepEqual(items.properties, { desde: { type: 'integer' } })
})

test('geminiJson: manda frames + prompt + responseSchema limpio y parsea JSON', async () => {
  let capturedUrl = ''
  let capturedBody: Record<string, unknown> = {}
  globalThis.fetch = (async (url: unknown, init?: RequestInit) => {
    capturedUrl = String(url)
    capturedBody = JSON.parse(String(init?.body || '{}'))
    return new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: '{"hasSubtitles":true}' }] }, finishReason: 'STOP' }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } })
  }) as typeof fetch

  const res = await geminiJson({
    apiKey: 'test-key',
    model: 'gemini-3.5-flash-lite',
    prompt: 'detecta',
    frames: ['AAAA'],
    schema: { type: 'object', additionalProperties: false, properties: { hasSubtitles: { type: 'boolean' } } },
    thinkingBudget: 0,
  })

  assert.match(capturedUrl, /gemini-3\.5-flash-lite:generateContent/)
  assert.deepEqual(res, { hasSubtitles: true })
  const parts = ((capturedBody.contents as Array<{ parts: unknown[] }>)[0]).parts
  assert.equal(parts.length, 2)
  assert.deepEqual(parts[0], { inlineData: { mimeType: 'image/jpeg', data: 'AAAA' } })
  const genCfg = capturedBody.generationConfig as Record<string, unknown>
  assert.deepEqual(genCfg.thinkingConfig, { thinkingLevel: 'minimal' })
  assert.equal('additionalProperties' in (genCfg.responseSchema as Record<string, unknown>), false)
})

test('geminiComoAnthropic: traduce tool_use, texto y usage al formato Anthropic Messages', async () => {
  let capturedUrl = ''
  let capturedBody: Record<string, unknown> = {}
  globalThis.fetch = (async (url: unknown, init?: RequestInit) => {
    capturedUrl = String(url)
    capturedBody = JSON.parse(String(init?.body || '{}'))
    return new Response(JSON.stringify({
      candidates: [{
        content: {
          parts: [
            { text: 'Buscando cliente...' },
            { functionCall: { name: 'buscar_cliente', args: { nombre: 'Ana' } } },
          ],
        },
        finishReason: 'STOP',
      }],
      usageMetadata: { promptTokenCount: 120, candidatesTokenCount: 45, cachedContentTokenCount: 10 },
    }), { status: 200, headers: { 'Content-Type': 'application/json' } })
  }) as typeof fetch

  const crear = geminiComoAnthropic('gem-key')
  const resp = await crear({
    model: 'claude-haiku-5-5',
    max_tokens: 1000,
    system: 'Eres asistente',
    messages: [{ role: 'user', content: 'Busca a Ana' }],
    tools: [{ name: 'buscar_cliente', description: 'Busca', input_schema: { type: 'object', additionalProperties: false, properties: { nombre: { type: 'string' } } } }],
  })

  assert.match(capturedUrl, /gemini-3\.5-flash-lite:generateContent/)
  assert.ok(capturedBody.systemInstruction)
  assert.ok(capturedBody.tools)
  assert.equal(resp.stop_reason, 'tool_use')
  assert.equal(resp.content.length, 2)
  assert.deepEqual(resp.content[0], { type: 'text', text: 'Buscando cliente...' })
  assert.equal((resp.content[1] as Record<string, unknown>).type, 'tool_use')
  assert.equal((resp.content[1] as Record<string, unknown>).name, 'buscar_cliente')
  assert.deepEqual((resp.content[1] as Record<string, unknown>).input, { nombre: 'Ana' })
  assert.deepEqual(resp.usage, {
    input_tokens: 120,
    output_tokens: 45,
    cache_read_input_tokens: 10,
    cache_creation_input_tokens: 0,
  })
})
