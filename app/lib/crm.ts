import type { User } from "@supabase/supabase-js";
import { CLIPS_BUCKET } from "@/app/lib/clips";
import { supabaseAdmin } from "@/app/lib/supabase/admin";
import { captionEntrega, nombreBucle, refEntrega, type Rol } from "@/app/lib/crm-core";
import { esPro, ownerEsPro } from "@/app/lib/pro";

// Revisar y enviar (Editar): acceso a Supabase (supabase/19_crm_editor.sql). Solo servidor (service role).
// Un «espacio» es la granja de un dueño (owner = su user id). El dueño y sus editores activos trabajan en él.

export const db = () => supabaseAdmin();

/** Columnas de editor_videos que ve la UI. */
export const VIDEO_COLS = "id, owner, uploaded_by, uploader_email, persona_id, account_ids, titulo, caption, storage_path, content_type, bytes, status, review_note, reviewer_email, reviewed_at, delivery_id, envios, created_at, updated_at";

/** `pro`: el dueño de la granja tiene TrustFarm Studio Pro (sin Pro la herramienta responde 402). */
export interface Espacio { owner: string; rol: Rol; email: string; pro: boolean }

const FALTA_SQL = /farm_personas|farm_team|editor_videos|persona_id/;

/** ¿El error es porque aún no se corrió supabase/19_crm_editor.sql? */
export function faltaSql(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  const c = err.code ?? "";
  if (c === "42P01" || c === "PGRST205") return true;
  return (c === "42703" || c === "PGRST204") && FALTA_SQL.test(err.message ?? "");
}

export const FALTA_SQL_RESP = () =>
  Response.json({ error: "Revisar y enviar aún no está activado: falta correr supabase/19_crm_editor.sql en la base de datos.", missingTable: true }, { status: 503 });

export const NO_ESPACIO = () => Response.json({ error: "No tienes acceso a esta granja." }, { status: 403 });

export const errorServidor = (donde: string, e: { message?: string } | null, msg = "No se pudo completar. Intenta de nuevo.") => {
  console.error(`[crm] ${donde}:`, e?.message ?? e);
  if (faltaSql(e)) return FALTA_SQL_RESP();
  return Response.json({ error: msg }, { status: 500 });
};

/** Activa las invitaciones pendientes para el correo del usuario (idempotente). */
export async function aceptarInvitaciones(user: User): Promise<void> {
  const email = (user.email || "").toLowerCase();
  if (!email) return;
  await db().from("farm_team")
    .update({ member_id: user.id, status: "active", accepted_at: new Date().toISOString() })
    .eq("email", email).eq("status", "invited").neq("owner", user.id);
}

/**
 * Espacio en el que actúa el usuario. `owner` vacío o el propio id → su granja (dueño).
 * Otro id → solo si es editor activo de esa granja.
 */
export async function espacioDe(user: User, owner?: string | null): Promise<Espacio | null> {
  const email = (user.email || "").toLowerCase();
  if (!owner || owner === user.id) return { owner: user.id, rol: "owner", email, pro: esPro(user) };
  if (!/^[0-9a-f-]{36}$/i.test(owner)) return null;
  const { data } = await db().from("farm_team").select("id").eq("owner", owner).eq("member_id", user.id).eq("status", "active").maybeSingle();
  return data ? { owner, rol: "editor", email, pro: await ownerEsPro(owner) } : null;
}

/** `?espacio=` de la URL (GET) o `espacio` del body. */
export function espacioPedido(req: Request, body?: Record<string, unknown>): string | null {
  const q = new URL(req.url).searchParams.get("espacio");
  if (q) return q;
  return typeof body?.espacio === "string" ? body.espacio : null;
}

/** Bucle web 'editor' de la persona (lo crea la primera vez). Nunca corre en el tick: status 'paused'. */
export async function bucleDePersona(owner: string, persona: { id: string; name: string; loop_id: string | null }): Promise<string> {
  if (persona.loop_id) {
    const { data } = await db().from("tool_loops").select("id").eq("id", persona.loop_id).eq("owner", owner).maybeSingle();
    if (data) return data.id as string;
  }
  const { data, error } = await db().from("tool_loops").insert({
    owner, site: "studio", tool: "editor", name: nombreBucle(persona.name),
    params: { persona_id: persona.id }, status: "paused", next_run_at: "2999-01-01T00:00:00Z",
  }).select("id").single();
  if (error || !data) throw new Error(`no se pudo crear el bucle de la persona: ${error?.message}`);
  await db().from("farm_personas").update({ loop_id: data.id }).eq("id", persona.id).eq("owner", owner);
  return data.id as string;
}

export interface VideoRow {
  id: string; owner: string; persona_id: string | null; titulo: string; caption: string; storage_path: string;
  bytes: number | null; status: string; delivery_id: string | null; envios: number; content_type: string;
}

/** Crea la entrega para TrustFarm Desktop. Devuelve el id de la entrega. */
export async function crearEntrega(video: VideoRow, persona: { id: string; name: string; loop_id: string | null }): Promise<{ id: string; envio: number }> {
  const loopId = await bucleDePersona(video.owner, persona);
  const envio = (video.envios ?? 0) + 1;
  const { data, error } = await db().from("tool_deliveries").insert({
    loop_id: loopId, owner: video.owner, source_ref: refEntrega(video.id, envio),
    titulo: video.titulo || persona.name, caption: captionEntrega(video.titulo, video.caption),
    storage_path: video.storage_path, bytes: video.bytes,
  }).select("id").single();
  if (error || !data) throw new Error(`no se pudo crear la entrega: ${error?.message}`);
  return { id: data.id as string, envio };
}

export async function firmarVideo(path: string, segundos = 3600): Promise<string | null> {
  const { data } = await db().storage.from(CLIPS_BUCKET).createSignedUrl(path, segundos);
  return data?.signedUrl ?? null;
}

/** Tamaño del archivo subido (null si no existe). */
export async function tamanoArchivo(path: string): Promise<number | null> {
  const i = path.lastIndexOf("/");
  const { data } = await db().storage.from(CLIPS_BUCKET).list(path.slice(0, i), { search: path.slice(i + 1), limit: 5 });
  const f = (data ?? []).find((x) => x.name === path.slice(i + 1));
  if (!f) return null;
  const size = (f.metadata as { size?: number } | null)?.size;
  return typeof size === "number" ? size : 0;
}
