// Reglas puras para Variaciones únicas en la nube (VPS vía trustclip + clip_jobs).
// Sin Next.js ni Supabase: se prueba directamente con `node --test`.

import { EDITAR_PRECIOS, VARIACIONES_LIMITE_DIARIO_FREE, VARIACIONES_LIMITE_DIARIO_PRO } from "./editar.ts";
import { FILTROS_DISPOSITIVO, type FiltroDispositivo } from "./pantalla-real.ts";
import { LOGO_POSITIONS, type LogoPos } from "./video/profiles.ts";

export const MAX_VARIACIONES_NUBE = 50;
export const MAX_LOGO_B64_CHARS = 700_000; // ~500 KB en base64
export const ALLOWED_VIDEO_EXTS = new Set(["mp4", "mov", "m4v", "webm", "mkv"]);
const FILTROS_VALIDOS = new Set<string>(FILTROS_DISPOSITIVO.map((f) => f.id));

export interface PlantillaNube {
  look: string;
  zoom: number;
  velocidad: number;
  subtitulos: {
    activo: boolean;
    color: string;
    tamano: string;
    posicion: string;
  };
  marca: {
    activo: boolean;
    texto: string;
  };
  handle: string;
  network?: string;
}

export interface VariacionesOpcionesLimpias {
  tipo: "variaciones";
  nombre: string;
  ext: string;
  numVars: number;
  subsOn: boolean;
  pantallaOn: boolean;
  pantalla: FiltroDispositivo;
  logoPos: LogoPos;
  logo_b64?: string;
  plantilla?: PlantillaNube | null;
  duracion_seg?: number;
}

export interface VariacionItemResultado {
  index: number;
  name: string;
  file: string;
  size_bytes: number;
  plantilla_id?: string | null;
}

export interface VariacionesResultado {
  items: VariacionItemResultado[];
  total: number;
  subs_status?: string | null;
  warning?: string | null;
}

const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));

function sanitizePlantilla(raw: unknown): PlantillaNube | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const look = typeof o.look === "string" ? o.look.slice(0, 40) : "original";
  const zoom = typeof o.zoom === "number" && Number.isFinite(o.zoom) ? clamp(o.zoom, 1, 1.1) : 1;
  const velocidad = typeof o.velocidad === "number" && Number.isFinite(o.velocidad) ? clamp(o.velocidad, 0.9, 1.1) : 1;
  const sub = (o.subtitulos && typeof o.subtitulos === "object" ? o.subtitulos : {}) as Record<string, unknown>;
  const marca = (o.marca && typeof o.marca === "object" ? o.marca : {}) as Record<string, unknown>;
  const handle = typeof o.handle === "string" ? o.handle.trim().slice(0, 60) : "";
  const network = typeof o.network === "string" ? o.network.slice(0, 20) : undefined;
  return {
    look,
    zoom: Number(zoom.toFixed(2)),
    velocidad: Number(velocidad.toFixed(2)),
    subtitulos: {
      activo: !!sub.activo,
      color: typeof sub.color === "string" ? sub.color.slice(0, 20) : "blanco",
      tamano: typeof sub.tamano === "string" ? sub.tamano.slice(0, 20) : "medio",
      posicion: typeof sub.posicion === "string" ? sub.posicion.slice(0, 20) : "abajo",
    },
    marca: {
      activo: !!marca.activo,
      texto: typeof marca.texto === "string" ? marca.texto.trim().slice(0, 60) : "",
    },
    handle,
    ...(network ? { network } : {}),
  };
}

/** Valida y limpia el body de POST /api/editar/variaciones. */
export function parseOpcionesVariaciones(body: Record<string, unknown>): { ok: true; data: VariacionesOpcionesLimpias } | { ok: false; error: string } {
  const rawName = String(body.nombre || "video").replace(/[^\p{L}\p{N} _.-]/gu, "").trim().slice(0, 80);
  const nombre = rawName || "video";
  const extIn = String(body.ext || "mp4").toLowerCase().replace(/^\./, "");
  const ext = ALLOWED_VIDEO_EXTS.has(extIn) ? extIn : "mp4";

  const numVarsRaw = Number(body.numVars);
  const numVars = Number.isFinite(numVarsRaw) ? clamp(Math.round(numVarsRaw), 1, MAX_VARIACIONES_NUBE) : 5;

  const subsOn = !!body.subsOn;
  const pantallaOn = !!body.pantallaOn;
  const pantallaIn = typeof body.pantalla === "string" ? body.pantalla : "cualquiera";
  const pantalla: FiltroDispositivo = FILTROS_VALIDOS.has(pantallaIn) ? (pantallaIn as FiltroDispositivo) : "cualquiera";

  const logoPosIn = typeof body.logoPos === "string" ? body.logoPos : "tr";
  const logoPos: LogoPos = logoPosIn in LOGO_POSITIONS ? (logoPosIn as LogoPos) : "tr";

  let logo_b64: string | undefined;
  if (typeof body.logo_b64 === "string" && body.logo_b64.trim()) {
    const cleaned = body.logo_b64.trim();
    if (!/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(cleaned)) {
      return { ok: false, error: "El logo debe ser una imagen PNG, JPG o WEBP válida." };
    }
    if (cleaned.length > MAX_LOGO_B64_CHARS) {
      return { ok: false, error: "El logo es demasiado pesado (máx. 500 KB)." };
    }
    logo_b64 = cleaned;
  }

  const durRaw = Number(body.duracion_seg);
  const duracion_seg = Number.isFinite(durRaw) && durRaw > 0 && durRaw < 24 * 3600 ? Math.round(durRaw) : undefined;
  const plantilla = sanitizePlantilla(body.plantilla);

  return {
    ok: true,
    data: {
      tipo: "variaciones",
      nombre,
      ext,
      numVars,
      subsOn,
      pantallaOn,
      pantalla,
      logoPos,
      ...(logo_b64 ? { logo_b64 } : {}),
      ...(plantilla ? { plantilla } : {}),
      ...(duracion_seg ? { duracion_seg } : {}),
    },
  };
}

/**
 * Calcula créditos a cobrar por 1 lote (1 video fuente → N variaciones):
 * - Admins: 0
 * - Pro: 0 por el render en VPS; solo paga IA si activa subtítulos
 * - Sin Pro: precioRender (10 cr.) + IA si activa subtítulos
 */
export function calcularCobroVariaciones(params: {
  esAdmin: boolean;
  esPro: boolean;
  subsOn: boolean;
  precioRender?: number;
  precioSubs?: number;
}): number {
  if (params.esAdmin) return 0;
  const render = params.esPro ? 0 : (params.precioRender ?? EDITAR_PRECIOS.variacionesNube);
  const subs = params.subsOn ? (params.precioSubs ?? EDITAR_PRECIOS.transcripcion) : 0;
  return render + subs;
}

/** Límite diario de lotes de Variaciones en VPS (null = ilimitado para admins). */
export function limiteDiarioVariaciones(params: { esAdmin: boolean; esPro: boolean }): number | null {
  if (params.esAdmin) return null;
  return params.esPro ? VARIACIONES_LIMITE_DIARIO_PRO : VARIACIONES_LIMITE_DIARIO_FREE;
}

/** Porcentaje (0..100) para barra de progreso a partir del estado y variaciones ya generadas. */
export function porcentajeVariaciones(job: {
  status: string;
  options?: { numVars?: number } | null;
  result?: { items?: unknown[]; total?: number } | null;
}): number {
  if (job.status === "listo") return 100;
  if (job.status === "error") return 0;
  if (job.status === "subiendo") return 5;
  if (job.status === "pendiente") return 10;
  const total = Math.max(1, Number(job.result?.total || job.options?.numVars || 1));
  const hechos = Array.isArray(job.result?.items) ? job.result!.items!.length : 0;
  return Math.min(96, Math.max(15, Math.round(15 + (hechos / total) * 80)));
}
