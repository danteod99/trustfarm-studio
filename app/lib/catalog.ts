// Catálogo único de modelos, precios en créditos y paquetes.
// US$1 = 100 créditos (1 crédito = US$0.01) al precio base (paquete Inicial). Los paquetes grandes
// regalan créditos extra, así que el margen mínimo se calcula con el de Agencia.
// 2026-12: la unidad se reescaló ×10 (antes 1 crédito = US$0.10); el valor en dólares de cada
// precio y saldo no cambió (migración supabase/18_creditos_x10.sql).
//
// Costos reales de proveedor (oficiales Google 2026-10-15; fal.ai por verificar
// en la página de cada modelo antes de lanzar):
//   Nano Banana 2 (gemini-3.1-flash-image) $0.101/img · Nano Banana Pro $0.134/img
//   Video: Gemini Omni 1.1 Flash (Veo 3.1 Preview se apagó el 2026-10-22), medido el
//   2026-11-04: $0.10/s 720p · $0.15/s 1080p (con audio). Lite y Fast usan el mismo modelo.
//   Qwen-Image (fal) ~$0.02/img · Wan 2.2 A14B (fal) ~$0.40 por clip 720p de 5 s

/** Créditos por dólar al precio base (la base de datos guarda esta unidad en ai_creditos_unidad). */
export const CREDITOS_POR_USD = 100;

export type Kind = "image" | "video";
export type Provider = "gemini-image" | "veo" | "fal" | "local" | "runpod";
export type Aspect = "16:9" | "9:16" | "1:1";
export type Resolution = "480p" | "720p" | "1080p";

export interface ModelDef {
  id: string;
  /** Id que ven los clientes (web, URLs y API): nunca revela qué IA hay detrás. */
  publicId: string;
  kind: Kind;
  provider: Provider;
  /** Nombre de marca que ven los clientes. */
  name: string;
  /** Modelo real detrás (solo para el admin). */
  engine: string;
  tagline: string;
  /** ID del modelo en el proveedor. Para fal: { t2v, i2v } o el endpoint de imagen. */
  providerModel: string;
  providerModelImage?: string;
  aspects: Aspect[];
  /** Solo video */
  durations?: number[];
  resolutions?: Resolution[];
  /** Créditos por imagen, o créditos por segundo según resolución. */
  credits: number | Partial<Record<Resolution, number>>;
  acceptsImage: boolean;
  badge?: string;
  /** Lo genera el servidor local (GPU en casa) cuando está en línea; si no, la nube. */
  localCapable?: boolean;
  /** Solo admins lo ven (modelos en prueba, sin precio definitivo). */
  adminOnly?: boolean;
  /** Modelo retirado para clientes: lo que pida este se cambia por el indicado. */
  replacedBy?: string;
  /** Lo puede generar RunPod (desborde del servidor de casa, o único lugar si provider = "runpod"). */
  cloud?: boolean;
}

export interface Capacity {
  /** Modelos que el servidor de casa puede generar ahora. */
  online: string[];
  fal: boolean;
  runpod: boolean;
}

/** ¿Se puede generar este modelo ahora mismo? (Gemini/Veo siempre). */
export function available(m: ModelDef, c: Capacity): boolean {
  if (m.provider === "gemini-image" || m.provider === "veo") return true;
  if (m.cloud && c.runpod) return true;
  if (m.localCapable && c.online.includes(m.id)) return true;
  return m.provider === "fal" && c.fal;
}

export const MODELS: ModelDef[] = [
  {
    id: "nano-banana-2",
    publicId: "foto-plus",
    kind: "image",
    provider: "gemini-image",
    name: "Trust Foto Plus",
    engine: "Nano Banana 2",
    tagline: "Rápido y fotorrealista. Ideal para anuncios y producto.",
    providerModel: "gemini-3.1-flash-image",
    aspects: ["1:1", "9:16", "16:9"],
    credits: 30,
    acceptsImage: true,
  },
  {
    id: "nano-banana-pro",
    publicId: "foto-ultra",
    kind: "image",
    provider: "gemini-image",
    name: "Trust Foto Ultra",
    engine: "Nano Banana Pro",
    tagline: "Nuestra máxima calidad, con texto legible dentro de la imagen.",
    providerModel: "gemini-3-pro-image",
    aspects: ["1:1", "9:16", "16:9"],
    credits: 40,
    acceptsImage: true,
    badge: "Calidad",
  },
  {
    id: "qwen-image",
    publicId: "foto",
    kind: "image",
    provider: "fal",
    name: "Trust Foto",
    engine: "Qwen-Image (fal)",
    tagline: "El más económico. Bueno para volumen y texto en la imagen.",
    providerModel: "fal-ai/qwen-image",
    aspects: ["1:1", "9:16", "16:9"],
    credits: 10,
    acceptsImage: true,
    badge: "Económico",
    localCapable: true,
    cloud: true,
  },
  {
    id: "z-image",
    publicId: "foto-flash",
    kind: "image",
    provider: "local",
    name: "Trust Foto Flash",
    engine: "Z-Image Turbo",
    tagline: "Fotos realistas en segundos al menor costo.",
    providerModel: "z_image_turbo",
    aspects: ["1:1", "9:16", "16:9"],
    credits: 10,
    acceptsImage: false,
    badge: "Económico",
    localCapable: true,
    cloud: true,
  },
  {
    id: "veo-lite",
    publicId: "cine-lite",
    kind: "video",
    provider: "veo",
    name: "Trust Cine Lite",
    engine: "Gemini Omni 1.1 Flash",
    tagline: "Video con audio al menor costo.",
    providerModel: "gemini-omni-1.1-flash",
    aspects: ["9:16", "16:9"],
    durations: [4, 6, 8],
    resolutions: ["720p", "1080p"],
    credits: { "720p": 15, "1080p": 22.5 },
    acceptsImage: true,
    badge: "Económico",
  },
  {
    id: "veo-fast",
    publicId: "cine",
    kind: "video",
    provider: "veo",
    name: "Trust Cine",
    engine: "Gemini Omni 1.1 Flash",
    tagline: "Mejor movimiento, diálogo y lip-sync en español.",
    providerModel: "gemini-omni-1.1-flash",
    aspects: ["9:16", "16:9"],
    durations: [4, 6, 8],
    resolutions: ["720p", "1080p"],
    credits: { "720p": 22.5, "1080p": 27.5 },
    acceptsImage: true,
    badge: "Calidad",
  },
  {
    id: "wan-22",
    publicId: "clip",
    // Retirado 2026-11-07: Wan 2.2 5B daba mala calidad al mismo precio que Trust Clip Pro.
    adminOnly: true,
    replacedBy: "wan-14b",
    kind: "video",
    provider: "fal",
    name: "Trust Clip",
    engine: "Wan 2.2 (fal)",
    tagline: "Clips de 5 s sin audio, perfecto para B-roll.",
    providerModel: "fal-ai/wan/v2.2-a14b/text-to-video",
    providerModelImage: "fal-ai/wan/v2.2-a14b/image-to-video",
    aspects: ["9:16", "16:9", "1:1"],
    durations: [5],
    resolutions: ["480p", "720p"],
    credits: { "480p": 12, "720p": 20 },
    acceptsImage: true,
    localCapable: true,
    cloud: true,
  },
];

// Modelos grandes: solo en RunPod. Precios aprobados 30-10 con el costo medido (~US$0.001/s de GPU, margen ≥3×).
MODELS.push(
  {
    id: "qwen-image-pro",
    publicId: "foto-pro",
    kind: "image",
    provider: "runpod",
    name: "Trust Foto Pro",
    engine: "Qwen-Image 2.1 Pro",
    tagline: "Texto perfecto dentro de la imagen y personajes con foto de referencia.",
    providerModel: "qwen_image_2.1_bf16",
    aspects: ["1:1", "9:16", "16:9"],
    credits: 40,
    acceptsImage: true,
    badge: "Calidad",
    cloud: true,
  },
  {
    id: "wan-14b",
    publicId: "clip-pro",
    kind: "video",
    provider: "runpod",
    name: "Trust Clip Pro",
    engine: "Wan 2.2 14B",
    tagline: "Movimiento de alta calidad sin audio, ideal para B-roll y estilos.",
    providerModel: "wan2.2_14B",
    aspects: ["9:16", "16:9", "1:1"],
    durations: [5],
    resolutions: ["480p", "720p"],
    credits: { "480p": 12, "720p": 20 },
    acceptsImage: true,
    cloud: true,
  },
  {
    id: "ltx-25",
    publicId: "cine-voz",
    kind: "video",
    provider: "runpod",
    name: "Trust Cine Voz",
    engine: "LTX-2.5",
    tagline: "Video con voces sincronizadas y sonido, a buen precio.",
    providerModel: "ltx-2.5-22b",
    aspects: ["9:16", "16:9", "1:1"],
    durations: [5, 8],
    resolutions: ["720p", "1080p"],
    credits: { "720p": 20, "1080p": 30 },
    acceptsImage: true,
    badge: "Con audio",
    cloud: true,
  }
);

/** Acepta el id interno o el público (lo que mandan la web, las URLs y la API). */
export function getModel(id: string): ModelDef | undefined {
  return MODELS.find((m) => m.id === id || m.publicId === id);
}

/** Id interno → id público, para todo lo que sale hacia el cliente. */
export function publicModelId(id: string): string {
  return getModel(id)?.publicId ?? id;
}

export interface GenOptions {
  aspect: Aspect;
  duration?: number;
  resolution?: Resolution;
}

/** En los modelos de Google (Veo), 1080p solo existe para clips de 8 s. */
export function validOptions(m: ModelDef, o: GenOptions): string | null {
  if (!m.aspects.includes(o.aspect)) return "Formato no disponible para este modelo.";
  if (m.kind === "video") {
    if (!o.duration || !m.durations?.includes(o.duration)) return "Duración no válida.";
    if (!o.resolution || !m.resolutions?.includes(o.resolution)) return "Resolución no válida.";
    if (m.provider === "veo" && o.resolution === "1080p" && o.duration !== 8) return "En 1080p el clip debe durar 8 s.";
  }
  return null;
}

/**
 * Costo en créditos enteros. En video el precio por segundo puede tener medio crédito (p. ej. 22.5):
 * el total se redondea hacia arriba al crédito (US$0.01). Con la unidad vieja (US$0.10) el redondeo
 * subía hasta 0.9 crédito; ahora a lo sumo 0.5 crédito = medio centavo.
 */
export function creditCost(m: ModelDef, o: GenOptions): number {
  if (typeof m.credits === "number") return m.credits;
  const perSec = m.credits[o.resolution ?? "720p"] ?? 0;
  return Math.ceil(perSec * (o.duration ?? 0));
}

export interface Pack {
  id: string;
  name: string;
  credits: number;
  priceUsd: number;
  bonus?: string;
  popular?: boolean;
}

export const PACKS: Pack[] = [
  { id: "inicial", name: "Inicial", credits: 1000, priceUsd: 10 },
  { id: "creador", name: "Creador", credits: 2750, priceUsd: 25, bonus: "+10 %" },
  { id: "estudio", name: "Estudio", credits: 6000, priceUsd: 50, bonus: "+20 %", popular: true },
  { id: "agencia", name: "Agencia", credits: 13000, priceUsd: 100, bonus: "+30 %" },
];

/**
 * Oferta de entrada de anuncios: $1 por 100 créditos. NO va en PACKS (no se muestra en las páginas ni
 * baja el "desde"): se compra solo desde /creditos?oferta=1. Una por usuario y por tarjeta (ver pack-prueba.ts).
 */
export const PACK_PRUEBA: Pack = { id: "prueba", name: "Prueba", credits: 100, priceUsd: 1 };

/** 10-12-2026 (Dante): oferta de $1 APAGADA; la entrada vuelve a ser el plan mensual de $20. Poner true para reactivarla. */
export const OFERTA_PRUEBA_ACTIVA = false;

/** Plan mensual (Stripe Billing, precio STRIPE_SUB_PRICE_ID). Los créditos se acumulan como los de los paquetes. */
export const PLAN = { id: "mensual", name: "Plan mensual", priceUsd: 20, credits: 2600, bonus: "+30 %" } as const;

/**
 * TrustFarm Studio Pro por 30 días (1 mes de calendario) en un solo pago con cripto (NOWPayments), sin renovación.
 * Activa/extiende app_metadata.studio_pro (pro-core) e incluye los créditos del mes (PRO_CREDITOS = PLAN.credits).
 * Precio = el del Plan mensual: cambiar aquí si Dante decide otro. El precio que se cobra sale SOLO de aquí.
 */
/** Monto mínimo de una compra con cripto (NOWPayments). Los paquetes más baratos solo se venden con tarjeta. */
export const CRIPTO_MIN_USD = 20;

export const PRO_CRIPTO = { id: "pro30", name: "TrustFarm Studio Pro · 30 días", priceUsd: PLAN.priceUsd, meses: 1 } as const;

export function getPack(id: string): Pack | undefined {
  return id === PACK_PRUEBA.id ? PACK_PRUEBA : PACKS.find((p) => p.id === id);
}

export const MAX_PROMPT = 2000;
export const MAX_ACTIVE_JOBS = 3;
