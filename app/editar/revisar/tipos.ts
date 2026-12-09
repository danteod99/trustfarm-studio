import type { Network } from "@/app/lib/granja";
import type { EstadoEntrega, EstadoVideo, Rol } from "@/app/lib/crm-core";

export interface Persona { id: string; name: string; notes: string; loop_id: string | null }
export interface Cuenta { id: string; handle: string; network: Network; persona_id: string | null; notes: string }
export interface Video {
  id: string; persona_id: string | null; account_ids: string[]; titulo: string; caption: string;
  bytes: number | null; status: EstadoVideo; review_note: string; reviewer_email: string; reviewed_at: string | null;
  uploader_email: string; created_at: string; url: string | null; envios: number;
  entrega: { status: EstadoEntrega; delivered_at: string | null; purged_at: string | null } | null;
}
export interface Espacio { owner: string; rol: Rol; nombre: string }

/** fetch a la API del CRM con el espacio (granja) elegido. */
export function crmFetch(espacio: string, path: string, init?: RequestInit & { json?: unknown }) {
  const url = `/api/crm/${path}${path.includes("?") ? "&" : "?"}espacio=${encodeURIComponent(espacio)}`;
  const { json, ...rest } = init ?? {};
  return fetch(url, {
    cache: "no-store",
    ...rest,
    ...(json !== undefined ? { body: JSON.stringify(json), headers: { "Content-Type": "application/json" } } : {}),
  }).then(async (r) => {
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(d.error || "Algo falló. Intenta de nuevo."), { missingTable: !!d.missingTable, sinPro: !!d.sinPro, whatsapp: d.whatsapp });
    return d;
  });
}

export const fmtMB = (b: number | null) => (b ? `${(b / 1024 / 1024).toFixed(1)} MB` : "");
export const fmtFecha = (s: string | null) =>
  s ? new Date(s).toLocaleString("es-PE", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "";
