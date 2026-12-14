// Precios y cobro de las herramientas de /editar. Lo que corre 100 % en el navegador
// (variaciones, cortes, render) es gratis; solo se cobra lo que usa IA en el servidor.
// 1 crédito = US$0,01 (US$1 = 100 créditos). Los admins no pagan.

/** Precios en créditos (también se muestran en la UI antes de ejecutar). */
export const EDITAR_PRECIOS = {
  /** Transcripción con Whisper (subtítulos / retomas), por video. */
  transcripcion: 30,
  /** Detección de retomas y falsos comienzos con Claude, por video. */
  retomas: 50,
  /** Revisar si el video ya trae subtítulos quemados (antes de agregar otros), por video. */
  detectarSubs: 10,
  /** Multiclipping: análisis del video largo y clips en la nube, por video. */
  clips: 50,
  /** Multiclipping + variación «Pantalla real laptop/TV» en cada clip (solo bucles; la compone el servicio de clips). */
  clipsVariacion: 80,
  /** Perfil de TikTok o Instagram: bajar hasta 10 videos de un perfil, por trabajo. */
  perfil: 30,
  /** Perfil de TikTok o Instagram + variación «Pantalla real laptop/TV» o marco en cada video. */
  perfilVariacion: 50,
  /** Descargar un link individual de TikTok o Instagram (sin marca de agua). */
  descargar: 10,
  /** Descargar un link individual de TikTok o Instagram + variación «Pantalla real» o marco. */
  descargarVariacion: 30,
  /** Director IA (Gemini): analizar video de referencia y armar Biblia + guion de escenas. */
  directorAnalizar: 20,
  /** Variaciones únicas en la nube (VPS) por lote para usuarios sin Pro (Pro y admins = 0). */
  variacionesNube: 10,
} as const;

/** Límite diario de lotes de Variaciones únicas en la nube (los admins no tienen límite). */
export const VARIACIONES_LIMITE_DIARIO_PRO = 20;
export const VARIACIONES_LIMITE_DIARIO_FREE = 5;

/** Límite diario de descargas individuales por link (los admins no tienen límite). */
export const DESCARGAR_LIMITE_DIARIO = 20;

/** Límite diario de trabajos de Perfil de TikTok/Instagram (los admins no tienen límite). */
export const PERFIL_LIMITE_DIARIO = 5;

/** Límite diario de videos en Multiclipping (los admins no tienen límite). */
export const CLIPS_LIMITE_DIARIO = 5;

/** Tope del audio que se manda a transcribir: Vercel rechaza bodies de más de 4.5 MB. */
export const MAX_AUDIO_BYTES = 4_300_000;
