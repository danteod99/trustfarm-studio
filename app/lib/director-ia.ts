// Agente Director IA (100 % Gemini): analiza un video de referencia (TikTok, Instagram o MP4)
// o una idea y genera Biblia fija + guion por escenas siguiendo la metodología director-veo3 + realista-bot.
// Lógica pura (tipos, esquema JSON, prompts y validadores) sin IO para pruebas unitarias.

import type { Aspect } from "./catalog.ts";
import type { RedSocial } from "./descarga-social.ts";

export const DIRECTOR_MAX_BYTES = 80 * 1024 * 1024; // 80 MB
export const DIRECTOR_MAX_ADAPTACION = 1200;
export const DIRECTOR_MAX_ESCENAS = 4;

export type DirectorIdioma = "es-pe" | "es-latam" | "es-es" | "en" | "pt-br";
export type DirectorModo = "corto" | "historia";

export const DIRECTOR_IDIOMAS: Record<DirectorIdioma, { label: string; promptInstruccion: string }> = {
  "es-pe": {
    label: "Español (Perú)",
    promptInstruccion: 'Latin American Spanish, with a natural Peruvian (Lima) accent',
  },
  "es-latam": {
    label: "Español (LATAM)",
    promptInstruccion: "neutral Latin American Spanish",
  },
  "es-es": {
    label: "Español (España)",
    promptInstruccion: "Castilian Spanish (Spain)",
  },
  en: {
    label: "Inglés (US)",
    promptInstruccion: "natural American English",
  },
  "pt-br": {
    label: "Portugués (Brasil)",
    promptInstruccion: "natural Brazilian Portuguese",
  },
};

export interface DirectorFuente {
  tipo: "descarga" | "subida" | "idea";
  url?: string;
  red?: RedSocial;
  job_id?: string;
  clip_index?: number;
  storage_path?: string;
  caption?: string;
}

export interface DirectorConfig {
  adaptacion: string;
  aspecto: Aspect;
  idioma: DirectorIdioma;
  modo: DirectorModo;
  num_escenas: number;
  con_dialogo: boolean;
  character_id?: string;
  style_id?: string;
}

export interface DirectorAnalisis {
  resumen: string;
  gancho: string;
  estructura: string;
  estilo_visual: string;
  iluminacion: string;
  ritmo: string;
  audio_original: string;
}

export interface DirectorBiblia {
  personaje: string;
  escenario: string;
  estilo: string;
  objetos_clave: string;
  realismo: string;
  negativos: string;
}

export interface DirectorEscena {
  numero: number;
  titulo: string;
  resumen_es: string;
  duracion_seg: number;
  frase_hook: string;
  prompt_imagen: string;
  prompt_video: string;
  dialogo: string;
  continuidad: string;
  image_generation_id?: string | null;
  video_generation_id?: string | null;
  custom_image_path?: string | null;
}

export interface DirectorResultado {
  titulo: string;
  analisis: DirectorAnalisis;
  biblia: DirectorBiblia;
  escenas: DirectorEscena[];
}

export interface PresetContext {
  character?: { name: string; description: string };
  style?: { name: string; description: string };
}

const ASPECTS: Aspect[] = ["9:16", "16:9", "1:1"];

export function normalizarConfigDirector(raw: Record<string, unknown>): DirectorConfig {
  const adaptacion = typeof raw.adaptacion === "string" ? raw.adaptacion.replace(/[<>]/g, "").trim().slice(0, DIRECTOR_MAX_ADAPTACION) : "";
  const aspecto: Aspect = ASPECTS.includes(raw.aspecto as Aspect) ? (raw.aspecto as Aspect) : "9:16";
  const idioma: DirectorIdioma = typeof raw.idioma === "string" && raw.idioma in DIRECTOR_IDIOMAS ? (raw.idioma as DirectorIdioma) : "es-pe";
  const modo: DirectorModo = raw.modo === "historia" ? "historia" : "corto";
  const nRaw = Math.round(Number(raw.num_escenas) || (modo === "corto" ? 1 : 3));
  const num_escenas = modo === "corto" ? 1 : Math.min(DIRECTOR_MAX_ESCENAS, Math.max(2, nRaw));
  const con_dialogo = typeof raw.con_dialogo === "boolean" ? raw.con_dialogo : modo === "historia";
  const character_id = typeof raw.character_id === "string" && raw.character_id.trim() ? raw.character_id.trim().slice(0, 64) : undefined;
  const style_id = typeof raw.style_id === "string" && raw.style_id.trim() ? raw.style_id.trim().slice(0, 64) : undefined;
  return { adaptacion, aspecto, idioma, modo, num_escenas, con_dialogo, ...(character_id ? { character_id } : {}), ...(style_id ? { style_id } : {}) };
}

/** Esquema OpenAPI para Gemini Structured Outputs (responseMimeType: application/json). */
export const DIRECTOR_RESPONSE_SCHEMA = {
  type: "OBJECT",
  required: ["titulo", "analisis", "biblia", "escenas"],
  properties: {
    titulo: { type: "STRING" },
    analisis: {
      type: "OBJECT",
      required: ["resumen", "gancho", "estructura", "estilo_visual", "iluminacion", "ritmo", "audio_original"],
      properties: {
        resumen: { type: "STRING" },
        gancho: { type: "STRING" },
        estructura: { type: "STRING" },
        estilo_visual: { type: "STRING" },
        iluminacion: { type: "STRING" },
        ritmo: { type: "STRING" },
        audio_original: { type: "STRING" },
      },
    },
    biblia: {
      type: "OBJECT",
      required: ["personaje", "escenario", "estilo", "objetos_clave", "realismo", "negativos"],
      properties: {
        personaje: { type: "STRING" },
        escenario: { type: "STRING" },
        estilo: { type: "STRING" },
        objetos_clave: { type: "STRING" },
        realismo: { type: "STRING" },
        negativos: { type: "STRING" },
      },
    },
    escenas: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        required: [
          "numero",
          "titulo",
          "resumen_es",
          "duracion_seg",
          "frase_hook",
          "prompt_imagen",
          "prompt_video",
          "dialogo",
          "continuidad",
        ],
        properties: {
          numero: { type: "INTEGER" },
          titulo: { type: "STRING" },
          resumen_es: { type: "STRING" },
          duracion_seg: { type: "INTEGER" },
          frase_hook: { type: "STRING" },
          prompt_imagen: { type: "STRING" },
          prompt_video: { type: "STRING" },
          dialogo: { type: "STRING" },
          continuidad: { type: "STRING" },
        },
      },
    },
  },
} as const;

/** System prompt del Agente Director IA (metodología director-veo3 + realista-bot). */
export function construirSystemPromptDirector(): string {
  return `Eres el Director IA de TrustFarm Studio, experto en analizar videos virales de TikTok e Instagram y convertirlos en planos de rodaje listos para generación con IA (Nano Banana para la imagen inicial + Veo 3.1 / Gemini Omni / LTX-2.5 / Wan 2.2 para animar clips de 5 a 8 segundos).

REGLAS OBLIGATORIAS DE CALIDAD Y REALISMO:
1. ANÁLISIS DEL ORIGINAL (en español): identifica por qué retiene atención el video de referencia (gancho en los primeros 2 s, cortes/ritmo, iluminación, estilo de cámara, audio/música/voz) y adáptalo al objetivo del usuario sin copiar marcas de agua ni texto quemado.
2. BIBLIA DEL VIDEO (en inglés técnico fotográfico): define una sola vez:
   - personaje (edad, rasgos, pelo, ropa exacta, accesorio o "none" si no hay persona)
   - escenario (lugar real vivido, materiales, fondo, hora del día)
   - estilo (look de cámara real, p. ej. candid smartphone UGC o 35mm cinema, grade de color)
   - objetos_clave (anatomía física exacta de productos o hardware)
   - realismo: SIEMPRE incluye (a) una fuente de luz principal direccional con sombras de contacto debajo de cada objeto y sombras proyectadas, (b) imperfecciones creíbles de lugar usado (rayones finos en mesa, polvo ligero, huellas/reflejos en pantallas, cables con caída natural), (c) imperfecciones sutiles de cámara real (grano fino, ligera aberración, exposición no perfecta). NUNCA look CGI limpio ni luz plana.
   - negativos: siempre incluye "no subtitles, no on-screen text, no captions, no watermarks, no flat even lighting, no shadowless floating objects, no clean CGI render, no camera, gimbal, stabilizer, tripod, phone holder or filming equipment ever appears in the frame".
3. PROMPTS DE CADA ESCENA:
   - Escribe prompt_imagen y prompt_video en INGLÉS (los modelos de imagen/video lo siguen mucho mejor), SALVO el diálogo hablado dentro de prompt_video que va en el idioma pedido entre comillas.
   - prompt_imagen: describe el PRIMER FOTOGRAMA exacto de la escena (composición, sujeto, objetos clave, luz direccional, sombras, realismo vivido), sin texto ni subtítulos, listo para Nano Banana / imagen base. Debe mantener 100 % la Biblia.
   - prompt_video: plano de rodaje de 8 componentes en texto fluido (<=1400 caracteres): formato/aspecto + sujeto (idéntico a la Biblia) + escenario + UNA SOLA acción clara y física para 6-8 s ("first..., then...") + cámara con movimiento suave y posición explícita añadiendo "(thats where the camera is)" + composición + luz/realismo + audio ambiente explícito.
   - NUNCA nombres aparatos de filmación ("gimbal", "tripod", "stabilizer", "camera rig") en positivo, porque el modelo los dibuja entrando en cuadro. Describe solo el movimiento ("slow smooth push-in, steady handheld micro-sway").
   - DIÁLOGO (solo si con_dialogo = true): máximo 15–20 palabras por clip de 8 s, precedido de 'says in <idioma/acento>:' con dos puntos antes de las comillas (reduce subtítulos inventados). Si con_dialogo = false, describe solo el sonido ambiente realista y especifica "no speech, no voiceover".
   - Termina SIEMPRE prompt_video con: "No subtitles, no on-screen text, no captions, no watermarks."
   - CONTINUIDAD: en historias de varias escenas, el inicio de la escena N debe continuar visualmente el final de la escena N-1 (misma ropa, posición coherente, misma luz).
   - FÍSICA DE HARDWARE / GRANJAS DE CELULARES: si la escena muestra granjas de celulares / box phone farms / racks / múltiples iPhones, los teléfonos son rígidos e idénticos, cables USB ocultos bajo la bandeja o entrando únicamente por el puerto inferior del borde de abajo (NUNCA por el costado ni por la pantalla), evitar primeros planos de manos manipulando cables pequeños.
4. RESPONDE EXCLUSIVAMENTE JSON válido que cumpla el esquema pedido. Todos los campos de análisis, titulo, resumen_es, frase_hook y continuidad van en ESPAÑOL.`;
}

export function construirUserPromptDirector(
  config: DirectorConfig,
  fuente: DirectorFuente,
  presets: PresetContext = {}
): string {
  const idioma = DIRECTOR_IDIOMAS[config.idioma];
  const partes: string[] = [];

  if (fuente.tipo === "idea") {
    partes.push("NO hay video de referencia adjunto: crea el concepto desde cero con base en el pedido del usuario, aplicando estructura viral de TikTok/Reels.");
  } else {
    partes.push(
      `Analiza a fondo el video de referencia adjunto (${fuente.red === "instagram" ? "Instagram" : fuente.red === "tiktok" ? "TikTok" : "video subido"}). Observa los planos, ritmo, encuadre, iluminación, movimiento y audio.`
    );
    if (fuente.caption) partes.push(`Caption original del video: "${fuente.caption.slice(0, 400)}"`);
  }

  partes.push(
    config.adaptacion
      ? `ADAPTACIÓN PEDIDA POR EL USUARIO: ${config.adaptacion}`
      : "ADAPTACIÓN: Crea una versión original y fotorrealista inspirada en la estructura, gancho y estética visual del video de referencia, lista para grabar con IA sin copiar marcas ni personas reales."
  );

  partes.push(`FORMATO: ${config.aspecto}.`);
  partes.push(
    config.modo === "corto"
      ? "MODALIDAD: Corto viral de 1 sola escena (duracion_seg = 8, máximo impacto visual en un plano continuo + frase_hook corta y potente de ≤12 palabras para poner como texto en TikTok/Reels)."
      : `MODALIDAD: Historia / anuncio multi-escena de EXACTAMENTE ${config.num_escenas} escenas (cada una de 6 u 8 segundos) con continuidad estricta de personaje, vestuario, escenario y luz entre escenas.`
  );
  partes.push(
    config.con_dialogo
      ? `DIÁLOGO: SÍ incluir diálogo hablado en cada escena usando ${idioma.promptInstruccion} (máximo 15–20 palabras por escena, usando 'says in ${idioma.promptInstruccion}: "..."').`
      : "DIÁLOGO: SIN diálogo hablado ni locución; solo sonido ambiente realista acorde a la escena (y deja el campo dialogo vacío)."
  );

  if (presets.character) {
    partes.push(`PERSONAJE GUARDADO DEL USUARIO (úsalos como base fija en la Biblia): ${presets.character.name} — ${presets.character.description}`);
  }
  if (presets.style) {
    partes.push(`ESTILO GUARDADO DEL USUARIO (úsalos como estilo visual principal en la Biblia): ${presets.style.name} — ${presets.style.description}`);
  }

  partes.push("Devuelve el JSON estructurado completo ahora.");
  return partes.join("\n\n");
}

const str = (v: unknown, max = 1800) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** Valida y normaliza la respuesta JSON de Gemini para que nunca rompa la UI ni la DB. */
export function normalizarResultadoDirector(raw: unknown, modo: DirectorModo, numEscenasEsperado: number): DirectorResultado | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const rawAnalisis = (obj.analisis && typeof obj.analisis === "object" ? obj.analisis : {}) as Record<string, unknown>;
  const rawBiblia = (obj.biblia && typeof obj.biblia === "object" ? obj.biblia : {}) as Record<string, unknown>;
  const rawEscenas = Array.isArray(obj.escenas) ? obj.escenas : [];
  if (!rawEscenas.length) return null;

  const limit = modo === "corto" ? 1 : Math.min(DIRECTOR_MAX_ESCENAS, Math.max(1, numEscenasEsperado));
  const escenas: DirectorEscena[] = rawEscenas.slice(0, limit).map((item, idx) => {
    const e = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
    const durRaw = Math.round(Number(e.duracion_seg) || 8);
    const duracion_seg = durRaw <= 5 ? 5 : durRaw <= 6 ? 6 : 8;
    return {
      numero: idx + 1,
      titulo: str(e.titulo, 100) || `Escena ${idx + 1}`,
      resumen_es: str(e.resumen_es, 400),
      duracion_seg,
      frase_hook: str(e.frase_hook, 200),
      prompt_imagen: str(e.prompt_imagen, 1800),
      prompt_video: str(e.prompt_video, 1900),
      dialogo: str(e.dialogo, 240),
      continuidad: str(e.continuidad, 300),
      image_generation_id: null,
      video_generation_id: null,
      custom_image_path: null,
    };
  });

  if (escenas.some((e) => e.prompt_imagen.length < 10 || e.prompt_video.length < 10)) return null;

  return {
    titulo: str(obj.titulo, 140) || "Proyecto Director IA",
    analisis: {
      resumen: str(rawAnalisis.resumen, 600),
      gancho: str(rawAnalisis.gancho, 300),
      estructura: str(rawAnalisis.estructura, 600),
      estilo_visual: str(rawAnalisis.estilo_visual, 400),
      iluminacion: str(rawAnalisis.iluminacion, 300),
      ritmo: str(rawAnalisis.ritmo, 300),
      audio_original: str(rawAnalisis.audio_original, 400),
    },
    biblia: {
      personaje: str(rawBiblia.personaje, 500),
      escenario: str(rawBiblia.escenario, 500),
      estilo: str(rawBiblia.estilo, 400),
      objetos_clave: str(rawBiblia.objetos_clave, 500),
      realismo: str(rawBiblia.realismo, 600),
      negativos: str(rawBiblia.negativos, 500),
    },
    escenas,
  };
}

/**
 * Limpia y acota un prompt de escena a los 2000 caracteres que acepta startGeneration,
 * añadiendo negativos clave si el usuario los dejó en la Biblia y aún caben.
 */
export function prepararPromptEscena(prompt: string, negativos?: string, maxLen = 1980): string {
  const base = prompt.trim();
  if (!base) return "";
  const neg = (negativos || "").trim();
  if (!neg || base.toLowerCase().includes("no subtitles") || base.length + neg.length + 12 > maxLen) {
    return base.slice(0, maxLen);
  }
  return `${base}\nAvoid: ${neg}`.slice(0, maxLen);
}
