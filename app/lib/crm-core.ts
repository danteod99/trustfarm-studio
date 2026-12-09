// Revisar y enviar (Editar, editor → granja): reglas puras compartidas por /editar/revisar y sus rutas API.
// Sin DOM ni Supabase: se prueban con node --test (tests/crm.test.ts).

import type { Network } from "./granja.ts";

export type Rol = "owner" | "editor";
export type EstadoVideo = "subiendo" | "revision" | "aprobado" | "rechazado";
export type AccionVideo = "subido" | "aprobar" | "rechazar" | "revisar";
export type EstadoEntrega = "pending_pickup" | "picked" | "delivered" | "expired" | "failed";

export const ESTADOS_VIDEO: EstadoVideo[] = ["subiendo", "revision", "aprobado", "rechazado"];

export const ESTADO_LABEL: Record<EstadoVideo, string> = {
  subiendo: "Subiendo",
  revision: "En revisión",
  aprobado: "Aprobado",
  rechazado: "Desaprobado",
};

export const ENTREGA_LABEL: Record<EstadoEntrega, string> = {
  pending_pickup: "Esperando a la granja",
  picked: "La granja lo está descargando",
  delivered: "En la granja",
  expired: "Venció sin recoger (7 días)",
  failed: "Falló la descarga en la granja",
};

/** Nombre de red en el CRM (YouTube = Shorts). */
export const RED_CRM: Record<Network, string> = {
  tiktok: "TikTok",
  instagram: "Instagram",
  facebook: "Facebook",
  youtube: "YouTube Shorts",
};

export const MAX_PERSONAS = 300;
export const MAX_EDITORES = 20;
export const MAX_VIDEO_MB = 500;
export const MAX_TITULO = 120;
export const MAX_CAPTION = 2200;
export const MAX_NOTA = 500;
export const VIDEO_MIME = ["video/mp4", "video/quicktime", "video/webm", "video/x-m4v"] as const;
const EXT: Record<string, string> = { "video/mp4": "mp4", "video/quicktime": "mov", "video/webm": "webm", "video/x-m4v": "m4v" };

export function extDeMime(mime: string): string | null {
  return EXT[mime] ?? null;
}

/** Ruta en el bucket `clips`. */
export function rutaVideo(owner: string, id: string, mime: string): string {
  return `editor/${owner}/${id}.${extDeMime(mime) ?? "mp4"}`;
}

export function normalizarEmail(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const e = raw.trim().toLowerCase();
  if (e.length < 3 || e.length > 200 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) return null;
  return e;
}

export function limpiarNombre(raw: unknown, max = 60): string | null {
  if (typeof raw !== "string") return null;
  const s = raw.replace(/\s+/g, " ").trim();
  return s && s.length <= max ? s : null;
}

export function limpiarTexto(raw: unknown, max: number): string {
  return typeof raw === "string" ? raw.replace(/\r\n/g, "\n").trim().slice(0, max) : "";
}

/** Qué puede hacer cada rol. El editor aprueba sus propios videos; solo el dueño maneja el equipo. */
export function puede(rol: Rol, que: "equipo" | "personas" | "subir" | "aprobar" | "borrar"): boolean {
  if (que === "equipo") return rol === "owner";
  return true;
}

/**
 * Transición de estado de un video. Devuelve el estado nuevo o un error.
 * - subido: subiendo → revision (el archivo ya está en la nube)
 * - aprobar: revision | rechazado → aprobado (crea la entrega); aprobado con entrega vencida/fallida → aprobado (reenvío)
 * - rechazar: revision → rechazado; aprobado solo si la granja aún no lo tomó
 * - revisar: rechazado → revision; aprobado solo si la granja aún no lo tomó (cancela el envío)
 */
export function transicion(
  estado: EstadoVideo,
  accion: AccionVideo,
  entrega: EstadoEntrega | null = null,
): { ok: true; estado: EstadoVideo; cancelaEntrega: boolean; creaEntrega: boolean } | { ok: false; error: string } {
  const sinTomar = entrega === null || entrega === "pending_pickup" || entrega === "expired" || entrega === "failed";
  switch (accion) {
    case "subido":
      return estado === "subiendo" ? { ok: true, estado: "revision", cancelaEntrega: false, creaEntrega: false } : { ok: false, error: "El video ya estaba subido." };
    case "aprobar":
      if (estado === "revision" || estado === "rechazado") return { ok: true, estado: "aprobado", cancelaEntrega: false, creaEntrega: true };
      if (estado === "aprobado" && (entrega === "expired" || entrega === "failed" || entrega === null)) {
        return { ok: true, estado: "aprobado", cancelaEntrega: false, creaEntrega: true };
      }
      return { ok: false, error: estado === "subiendo" ? "El video aún se está subiendo." : "El video ya está aprobado y enviado." };
    case "rechazar":
    case "revisar": {
      const destino: EstadoVideo = accion === "rechazar" ? "rechazado" : "revision";
      if (estado === "subiendo") return { ok: false, error: "El video aún se está subiendo." };
      if (estado === destino) return { ok: false, error: `El video ya está ${ESTADO_LABEL[destino].toLowerCase()}.` };
      if (estado === "aprobado") {
        if (!sinTomar) return { ok: false, error: entrega === "delivered" ? "La granja ya tiene este video; no se puede deshacer el envío." : "La granja lo está descargando; espera unos minutos." };
        return { ok: true, estado: destino, cancelaEntrega: entrega === "pending_pickup", creaEntrega: false };
      }
      if (accion === "rechazar" && estado !== "revision") return { ok: false, error: "Solo se desaprueba un video en revisión o aprobado." };
      return { ok: true, estado: destino, cancelaEntrega: false, creaEntrega: false };
    }
  }
}

export interface CuentaMin { id: string; handle: string; network: Network; persona_id: string | null }

/**
 * Cuenta que se muestra en la vista previa de una red: la elegida para el video en esa red,
 * si no la primera de la persona en esa red, si no null (se usa el nombre de la persona).
 */
export function cuentaParaVista(network: Network, cuentas: CuentaMin[], personaId: string | null, elegidas: string[]): CuentaMin | null {
  const deRed = cuentas.filter((c) => c.network === network && c.persona_id === personaId && personaId !== null);
  return deRed.find((c) => elegidas.includes(c.id)) ?? deRed[0] ?? null;
}

/** Handle de muestra cuando la persona no tiene cuenta en esa red. */
export function handleDeNombre(nombre: string): string {
  const h = nombre.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9._]+/g, ".").replace(/^\.+|\.+$/g, "");
  return h.slice(0, 30) || "tu.cuenta";
}

/** Redes a mostrar en la vista previa: las de la persona; si no tiene cuentas, todas. */
export function redesDeVista(cuentas: CuentaMin[], personaId: string | null): Network[] {
  const orden: Network[] = ["tiktok", "instagram", "facebook", "youtube"];
  const tiene = new Set(cuentas.filter((c) => personaId && c.persona_id === personaId).map((c) => c.network));
  const r = orden.filter((n) => tiene.has(n));
  return r.length ? r : orden;
}

/** Solo ids de cuentas que son de esa persona (lo que manda el navegador no se cree a ciegas). */
export function filtrarCuentas(ids: unknown, cuentas: CuentaMin[], personaId: string): string[] {
  const validas = new Set(cuentas.filter((c) => c.persona_id === personaId).map((c) => c.id));
  return [...new Set((Array.isArray(ids) ? ids : []).filter((x): x is string => typeof x === "string" && validas.has(x)))];
}

/** Referencia de la entrega (única por bucle): un número por envío para poder reenviar si venció. */
export const refEntrega = (videoId: string, envio: number) => `crm-${videoId}-${envio}`;

/** Nombre del bucle web de una persona (lo ve el operador en TrustFarm Desktop). */
export const nombreBucle = (persona: string) => `Studio · ${persona}`.slice(0, 80);

/**
 * Texto que va en el .txt de la entrega: el caption tal cual (lo publica el script del desktop).
 * Si no hay caption, el título.
 */
export function captionEntrega(titulo: string, caption: string): string {
  return caption.trim() || titulo.trim();
}

/** Zonas que tapa la interfaz de cada app (en % del alto/ancho de un 9:16), para la guía de zonas seguras. */
export const ZONAS_UI: Record<Network, { arriba: number; abajo: number; derecha: number }> = {
  tiktok: { arriba: 10, abajo: 22, derecha: 16 },
  instagram: { arriba: 9, abajo: 22, derecha: 15 },
  facebook: { arriba: 9, abajo: 24, derecha: 15 },
  youtube: { arriba: 8, abajo: 22, derecha: 16 },
};

// ---------------------------------------------------------------- envío desde las herramientas de Editar

export type ModoReparto = "uno-por-cuenta" | "todos-a-todas";

export interface Envio { video: number; persona: string; cuentas: string[] }

/**
 * Qué video va a qué cuentas cuando el editor envía resultados a la granja.
 * - uno-por-cuenta: el video 1 a la cuenta 1, el 2 a la 2… (si hay más de un lado, se repite el otro en orden).
 *   Es el caso de variaciones hechas para cuentas distintas.
 * - todos-a-todas: cada video a todas las cuentas elegidas (un envío por persona, con sus cuentas).
 * Las cuentas sin persona se ignoran: la granja recibe por persona.
 */
export function repartir(nVideos: number, cuentas: { id: string; persona_id: string | null }[], modo: ModoReparto): Envio[] {
  const con = cuentas.filter((c): c is { id: string; persona_id: string } => !!c.persona_id);
  if (nVideos <= 0 || !con.length) return [];
  if (modo === "uno-por-cuenta") {
    const total = Math.max(nVideos, con.length);
    return Array.from({ length: total }, (_, i) => {
      const c = con[i % con.length];
      return { video: i % nVideos, persona: c.persona_id, cuentas: [c.id] };
    });
  }
  const porPersona = new Map<string, string[]>();
  for (const c of con) porPersona.set(c.persona_id, [...(porPersona.get(c.persona_id) ?? []), c.id]);
  const out: Envio[] = [];
  for (let v = 0; v < nVideos; v++) for (const [persona, ids] of porPersona) out.push({ video: v, persona, cuentas: ids });
  return out;
}
