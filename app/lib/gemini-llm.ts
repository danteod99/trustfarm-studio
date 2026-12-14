// Cliente común de Gemini (REST v1beta) para todas las herramientas de texto, visión y pasarela IA
// de TrustFarm Studio. Reemplaza las llamadas a Anthropic/Claude usando la misma GEMINI_API_KEY.

import type { ParamsIA } from "./ia/reglas.ts";

const GEMINI_BASE = "https://generativelanguage.googleapis.com/v1beta/models";
const DEFAULT_TEXT_MODEL = "gemini-3.5-flash";
const DEFAULT_FAST_MODEL = "gemini-3.5-flash-lite";

export function geminiTextModel(): string {
  return (process.env.GEMINI_TEXT_MODEL || DEFAULT_TEXT_MODEL).trim() || DEFAULT_TEXT_MODEL;
}

export function geminiFastModel(): string {
  return (process.env.GEMINI_FAST_MODEL || DEFAULT_FAST_MODEL).trim() || DEFAULT_FAST_MODEL;
}

/** Elimina propiedades de JSON Schema que Gemini responseSchema no acepta (p. ej. additionalProperties). */
export function limpiarSchemaGemini(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(limpiarSchemaGemini);
  if (!schema || typeof schema !== "object") return schema;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(schema as Record<string, unknown>)) {
    if (k === "additionalProperties" || k === "$schema") continue;
    out[k] = limpiarSchemaGemini(v);
  }
  return out;
}

function combinarSignals(signal: AbortSignal | undefined, timeoutMs: number): AbortSignal {
  const local = AbortSignal.timeout(timeoutMs);
  return signal ? AbortSignal.any([signal, local]) : local;
}

export class GeminiHttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

interface GeminiCandidatePart {
  text?: string;
  thought?: boolean;
  functionCall?: { name?: string; args?: Record<string, unknown> };
}

interface GeminiResponse {
  candidates?: Array<{
    finishReason?: string;
    content?: { parts?: GeminiCandidatePart[] };
  }>;
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
    cachedContentTokenCount?: number;
  };
}

function extraerTexto(data: GeminiResponse): string {
  const parts = data.candidates?.[0]?.content?.parts || [];
  return parts
    .filter((p) => typeof p.text === "string" && !p.thought)
    .map((p) => p.text)
    .join("")
    .trim();
}

function limpiarJsonCrudo(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)```$/i);
  return fenced ? fenced[1].trim() : trimmed;
}

export interface GeminiJsonOptions {
  apiKey: string;
  prompt: string;
  schema?: Record<string, unknown>;
  frames?: string[];
  model?: string;
  maxTokens?: number;
  temperature?: number;
  thinkingBudget?: number;
  signal?: AbortSignal;
  maxRetries?: number;
  timeoutMs?: number;
}

/** Llama a Gemini generateContent y devuelve el JSON parseado, respetando el AbortSignal del tope de la ruta. */
export async function geminiJson(opts: GeminiJsonOptions): Promise<unknown> {
  const model = opts.model || geminiTextModel();
  const parts: Record<string, unknown>[] = [];
  for (const data of opts.frames || []) {
    parts.push({ inlineData: { mimeType: "image/jpeg", data } });
  }
  parts.push({ text: opts.prompt });

  const generationConfig: Record<string, unknown> = {
    responseMimeType: "application/json",
    maxOutputTokens: opts.maxTokens ?? 4096,
    temperature: opts.temperature ?? 0.2,
  };
  if (opts.schema) generationConfig.responseSchema = limpiarSchemaGemini(opts.schema);
  if (typeof opts.thinkingBudget === "number") {
    generationConfig.thinkingConfig = opts.thinkingBudget === 0
      ? { thinkingLevel: "minimal" }
      : { thinkingBudget: opts.thinkingBudget };
  }

  const body = JSON.stringify({
    contents: [{ role: "user", parts }],
    generationConfig,
  });

  const maxRetries = opts.maxRetries ?? 1;
  const timeoutMs = opts.timeoutMs ?? 100_000;
  let lastErr: unknown;

  for (let intento = 0; intento <= maxRetries; intento++) {
    if (opts.signal?.aborted) throw opts.signal.reason ?? new DOMException("Aborted", "AbortError");
    try {
      const res = await fetch(`${GEMINI_BASE}/${encodeURIComponent(model)}:generateContent`, {
        method: "POST",
        headers: {
          "x-goog-api-key": opts.apiKey,
          "Content-Type": "application/json",
        },
        body,
        signal: combinarSignals(opts.signal, timeoutMs),
      });
      if (!res.ok) {
        const txt = (await res.text().catch(() => "")).slice(0, 300);
        const err = new GeminiHttpError(res.status, `Gemini HTTP ${res.status}: ${txt}`);
        if ((res.status === 429 || res.status >= 500) && intento < maxRetries) {
          lastErr = err;
          await new Promise((r) => setTimeout(r, 1200 * (intento + 1)));
          continue;
        }
        throw err;
      }
      const data = (await res.json()) as GeminiResponse;
      const text = extraerTexto(data);
      if (!text) throw new Error(`Gemini sin respuesta (${data.candidates?.[0]?.finishReason || "empty"})`);
      return JSON.parse(limpiarJsonCrudo(text)) as unknown;
    } catch (err) {
      if (opts.signal?.aborted) throw err;
      lastErr = err;
      if (intento >= maxRetries) throw err;
      const status = (err as { status?: number })?.status;
      if (typeof status === "number" && status >= 400 && status < 500 && status !== 429) throw err;
    }
  }
  throw lastErr;
}

// --- Adaptador Anthropic Messages API → Gemini (para la pasarela de cajas / mini PCs) ---

function mapearModeloPasarela(modelo: string): string {
  if (modelo.includes("haiku")) {
    return (process.env.GEMINI_CHAT_MODEL || DEFAULT_FAST_MODEL).trim() || DEFAULT_FAST_MODEL;
  }
  return (process.env.GEMINI_VIDEO_MODEL || DEFAULT_TEXT_MODEL).trim() || DEFAULT_TEXT_MODEL;
}

function textoDeSystem(system: unknown): string {
  if (typeof system === "string") return system;
  if (Array.isArray(system)) {
    return system
      .map((b) => (b && typeof b === "object" && typeof (b as { text?: unknown }).text === "string" ? (b as { text: string }).text : ""))
      .filter(Boolean)
      .join("\n");
  }
  return "";
}

function convertirBloquesUsuario(content: unknown, toolNames: Map<string, string>): Record<string, unknown>[] {
  if (typeof content === "string") return [{ text: content }];
  if (!Array.isArray(content)) return [{ text: String(content ?? "") }];
  const parts: Record<string, unknown>[] = [];
  for (const raw of content) {
    if (!raw || typeof raw !== "object") continue;
    const b = raw as Record<string, unknown>;
    if (b.type === "text" && typeof b.text === "string") {
      parts.push({ text: b.text });
    } else if (b.type === "image" && b.source && typeof b.source === "object") {
      const s = b.source as Record<string, unknown>;
      if (s.type === "base64" && typeof s.data === "string") {
        parts.push({ inlineData: { mimeType: String(s.media_type || "image/jpeg"), data: s.data } });
      }
    } else if (b.type === "tool_use" && typeof b.name === "string") {
      if (typeof b.id === "string") toolNames.set(b.id, b.name);
      parts.push({ functionCall: { name: b.name, args: (b.input as Record<string, unknown>) || {} } });
    } else if (b.type === "tool_result") {
      const id = String(b.tool_use_id || "");
      const name = toolNames.get(id) || "tool";
      const resultText = typeof b.content === "string"
        ? b.content
        : Array.isArray(b.content)
          ? b.content.map((c) => (c && typeof c === "object" && "text" in c ? String((c as { text: unknown }).text) : "")).join("\n")
          : JSON.stringify(b.content ?? "");
      parts.push({ functionResponse: { name, response: { result: resultText } } });
    }
  }
  return parts.length ? parts : [{ text: "" }];
}

function convertirTools(tools: unknown[] | undefined): Record<string, unknown>[] | undefined {
  if (!Array.isArray(tools) || !tools.length) return undefined;
  const declarations = tools
    .filter((t): t is Record<string, unknown> => Boolean(t && typeof t === "object" && typeof (t as { name?: unknown }).name === "string"))
    .map((t) => {
      const decl: Record<string, unknown> = {
        name: String(t.name),
        description: typeof t.description === "string" ? t.description : "",
      };
      if (t.input_schema) decl.parameters = limpiarSchemaGemini(t.input_schema);
      return decl;
    });
  return declarations.length ? [{ functionDeclarations: declarations }] : undefined;
}

/**
 * Envía una solicitud en formato Anthropic Messages (`ParamsIA`) a Gemini y devuelve la respuesta
 * con la misma forma que Anthropic Messages, para mantener compatibilidad total con las cajas.
 */
export function geminiComoAnthropic(apiKey: string, opts?: { signal?: AbortSignal; timeoutMs?: number }) {
  const timeoutMs = opts?.timeoutMs ?? 110_000;
  return async (params: Pick<ParamsIA, "model" | "max_tokens" | "messages" | "system" | "tools" | "tool_choice">) => {
    const geminiModel = mapearModeloPasarela(String(params.model || ""));
    const toolNames = new Map<string, string>();
    const contents = (Array.isArray(params.messages) ? params.messages : []).map((raw) => {
      const m = (raw || {}) as { role?: string; content?: unknown };
      return {
        role: m.role === "assistant" ? "model" : "user",
        parts: convertirBloquesUsuario(m.content, toolNames),
      };
    });

    const payload: Record<string, unknown> = {
      contents,
      generationConfig: {
        maxOutputTokens: params.max_tokens || 4096,
      },
    };
    const sys = textoDeSystem(params.system);
    if (sys) payload.systemInstruction = { parts: [{ text: sys }] };
    const tools = convertirTools(params.tools);
    if (tools) {
      payload.tools = tools;
      const tc = params.tool_choice as { type?: string; name?: string } | undefined;
      if (tc?.type === "any") {
        payload.toolConfig = { functionCallingConfig: { mode: "ANY" } };
      } else if (tc?.type === "tool" && tc.name) {
        payload.toolConfig = { functionCallingConfig: { mode: "ANY", allowedFunctionNames: [tc.name] } };
      }
    }

    const res = await fetch(`${GEMINI_BASE}/${encodeURIComponent(geminiModel)}:generateContent`, {
      method: "POST",
      headers: {
        "x-goog-api-key": apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
      signal: combinarSignals(opts?.signal, timeoutMs),
    });

    if (!res.ok) {
      const txt = (await res.text().catch(() => "")).slice(0, 300);
      throw new GeminiHttpError(res.status, `Gemini HTTP ${res.status}: ${txt}`);
    }

    const data = (await res.json()) as GeminiResponse;
    const parts = data.candidates?.[0]?.content?.parts || [];
    const content: Record<string, unknown>[] = [];
    let hasToolUse = false;
    let idx = 0;

    for (const part of parts) {
      if (part.thought) continue;
      if (typeof part.text === "string" && part.text.length > 0) {
        content.push({ type: "text", text: part.text });
      } else if (part.functionCall?.name) {
        hasToolUse = true;
        content.push({
          type: "tool_use",
          id: `toolu_gem_${Date.now()}_${++idx}`,
          name: part.functionCall.name,
          input: part.functionCall.args || {},
        });
      }
    }

    const usage = data.usageMetadata || {};
    const finish = data.candidates?.[0]?.finishReason;
    return {
      id: `msg_gem_${Date.now()}`,
      type: "message",
      role: "assistant",
      model: params.model,
      content,
      stop_reason: hasToolUse ? "tool_use" : finish === "MAX_TOKENS" ? "max_tokens" : "end_turn",
      stop_sequence: null,
      usage: {
        input_tokens: usage.promptTokenCount ?? 0,
        output_tokens: usage.candidatesTokenCount ?? 0,
        cache_read_input_tokens: usage.cachedContentTokenCount ?? 0,
        cache_creation_input_tokens: 0,
      },
    };
  };
}
