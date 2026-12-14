import { geminiComoAnthropic } from "./gemini-llm.ts";
import type { ParamsIA } from "./ia/reglas.ts";

// Vercel mata la función al llegar a maxDuration y ahí el reembolso ya no corre. Por eso cada ruta
// que cobra antes de llamar a una IA corta todas sus llamadas con un solo tope, con margen de sobra
// para devolver los créditos: sumar timeouts por llamada no alcanza (reintentos, varias rondas).
const MARGEN_REEMBOLSO_MS = 30_000;

export function topeAbort(maxDurationSeg: number, margenMs = MARGEN_REEMBOLSO_MS): AbortSignal {
  return AbortSignal.timeout(maxDurationSeg * 1000 - margenMs);
}

/** Compatibilidad legacy: redirige al adaptador de Gemini respetando el tope de la ruta. */
export function claudeConTope(apiKey: string, tope: AbortSignal) {
  const crear = geminiComoAnthropic(apiKey, { signal: tope, timeoutMs: 100_000 });
  return (params: Pick<ParamsIA, "model" | "max_tokens" | "messages" | "system" | "tools" | "tool_choice"> | { model: string; max_tokens: number; messages: unknown[] }) =>
    crear(params as Pick<ParamsIA, "model" | "max_tokens" | "messages" | "system" | "tools" | "tool_choice">);
}
