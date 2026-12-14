// Motor Gemini para el Director IA: sube el video de referencia a Gemini File API,
// ejecuta análisis multimodal + guion estructurado JSON (100 % Gemini, sin Claude) y limpia el archivo temporal.

import {
  DIRECTOR_RESPONSE_SCHEMA,
  construirSystemPromptDirector,
  construirUserPromptDirector,
  normalizarResultadoDirector,
  type DirectorConfig,
  type DirectorFuente,
  type DirectorResultado,
  type PresetContext,
} from "@/app/lib/director-ia";
import { ProviderError } from "@/app/lib/providers/gemini";

const BASE = "https://generativelanguage.googleapis.com";
const DEFAULT_MODEL = "gemini-3.5-flash";

function apiKey(): string {
  const k = process.env.GEMINI_API_KEY;
  if (!k) throw new ProviderError("GEMINI_API_KEY no está configurada en el servidor.");
  return k;
}

export function directorModelName(): string {
  return (process.env.GEMINI_DIRECTOR_MODEL || DEFAULT_MODEL).trim() || DEFAULT_MODEL;
}

interface GeminiFile {
  name: string;
  uri: string;
  mimeType: string;
  state?: string;
}

/** Sube un MP4/video a Gemini File API (resumable upload) y espera hasta que quede ACTIVE. */
async function subirVideoAGemini(bytes: Buffer, mimeType: string, displayName: string): Promise<GeminiFile> {
  const key = apiKey();
  const startRes = await fetch(`${BASE}/upload/v1beta/files`, {
    method: "POST",
    headers: {
      "x-goog-api-key": key,
      "X-Goog-Upload-Protocol": "resumable",
      "X-Goog-Upload-Command": "start",
      "X-Goog-Upload-Header-Content-Length": String(bytes.byteLength),
      "X-Goog-Upload-Header-Content-Type": mimeType,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ file: { display_name: displayName } }),
  });
  if (!startRes.ok) {
    const txt = (await startRes.text()).slice(0, 300);
    throw new ProviderError(`No se pudo iniciar la subida del video a Gemini (HTTP ${startRes.status}): ${txt}`);
  }
  const uploadUrl = startRes.headers.get("x-goog-upload-url");
  if (!uploadUrl) throw new ProviderError("Gemini no devolvió URL de subida para el video.");

  const uploadRes = await fetch(uploadUrl, {
    method: "POST",
    headers: {
      "Content-Length": String(bytes.byteLength),
      "X-Goog-Upload-Offset": "0",
      "X-Goog-Upload-Command": "upload, finalize",
    },
    body: new Uint8Array(bytes),
  });
  if (!uploadRes.ok) {
    const txt = (await uploadRes.text()).slice(0, 300);
    throw new ProviderError(`No se pudo subir el video a Gemini (HTTP ${uploadRes.status}): ${txt}`);
  }
  const uploaded = (await uploadRes.json()) as { file?: GeminiFile };
  let file = uploaded.file;
  if (!file?.name || !file?.uri) throw new ProviderError("Gemini no devolvió la referencia del video subido.");

  // Espera a que Gemini termine de indexar el video (suele tomar 2–10 s).
  const deadline = Date.now() + 65_000;
  while (file.state === "PROCESSING") {
    if (Date.now() > deadline) {
      await borrarArchivoGemini(file.name);
      throw new ProviderError("El video tardó demasiado en procesarse en Gemini. Prueba con un video más corto.");
    }
    await new Promise((r) => setTimeout(r, 2000));
    const check = await fetch(`${BASE}/v1beta/${file.name}`, {
      headers: { "x-goog-api-key": key },
    });
    if (!check.ok) break;
    file = (await check.json()) as GeminiFile;
  }
  if (file.state === "FAILED") {
    await borrarArchivoGemini(file.name);
    throw new ProviderError("Gemini no pudo leer este formato de video. Prueba con un MP4 estándar.");
  }
  return file;
}

async function borrarArchivoGemini(name: string): Promise<void> {
  try {
    await fetch(`${BASE}/v1beta/${name}`, {
      method: "DELETE",
      headers: { "x-goog-api-key": apiKey() },
    });
  } catch {
    // Limpieza best-effort
  }
}

export async function analizarConDirectorGemini(input: {
  videoBytes?: Buffer;
  videoMime?: string;
  config: DirectorConfig;
  fuente: DirectorFuente;
  presets?: PresetContext;
}): Promise<DirectorResultado> {
  const key = apiKey();
  const model = directorModelName();
  let uploaded: GeminiFile | null = null;

  try {
    const parts: Record<string, unknown>[] = [];
    if (input.videoBytes && input.videoBytes.byteLength > 0) {
      uploaded = await subirVideoAGemini(input.videoBytes, input.videoMime || "video/mp4", "referencia-trustfarm.mp4");
      parts.push({ fileData: { mimeType: uploaded.mimeType || "video/mp4", fileUri: uploaded.uri } });
    }
    parts.push({ text: construirUserPromptDirector(input.config, input.fuente, input.presets) });

    const r = await fetch(`${BASE}/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: "POST",
      headers: { "x-goog-api-key": key, "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: construirSystemPromptDirector() }] },
        contents: [{ role: "user", parts }],
        generationConfig: {
          temperature: 0.7,
          responseMimeType: "application/json",
          responseSchema: DIRECTOR_RESPONSE_SCHEMA,
        },
      }),
    });

    if (!r.ok) {
      const txt = (await r.text()).slice(0, 400);
      if (r.status === 429) throw new ProviderError("Límite temporal de Gemini alcanzado. Intenta de nuevo en unos minutos.");
      throw new ProviderError(`Director IA (Gemini) falló (HTTP ${r.status}): ${txt}`);
    }

    const data = (await r.json()) as {
      candidates?: Array<{ finishReason?: string; content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("").trim() || "";
    if (!text) {
      const reason = data.candidates?.[0]?.finishReason || "respuesta vacía";
      throw new ProviderError(`Gemini no generó el guion (${reason}).`, reason === "SAFETY");
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new ProviderError("Gemini devolvió un formato inválido. Intenta nuevamente.");
    }

    const normalizado = normalizarResultadoDirector(parsed, input.config.modo, input.config.num_escenas);
    if (!normalizado) {
      throw new ProviderError("El guion devuelto estaba incompleto. Intenta de nuevo con una indicación más clara.");
    }
    return normalizado;
  } finally {
    if (uploaded?.name) await borrarArchivoGemini(uploaded.name);
  }
}
