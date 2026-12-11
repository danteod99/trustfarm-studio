import { getUser, UNAUTHORIZED } from "@/app/lib/auth";
import { CLIPS_BUCKET } from "@/app/lib/clips";
import {
  MAX_CAPTION, MAX_NOTA, MAX_TITULO, filtrarCuentas, limpiarTexto, puede, transicion,
  type AccionVideo, type CuentaMin, type EstadoEntrega, type EstadoVideo,
} from "@/app/lib/crm-core";
import { NO_ESPACIO, VIDEO_COLS, crearEntrega, db, errorServidor, espacioDe, espacioPedido, firmarVideo, tamanoArchivo, type VideoRow } from "@/app/lib/crm";
import { SIN_PRO } from "@/app/lib/pro";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };
const ACCIONES: AccionVideo[] = ["subido", "aprobar", "rechazar", "revisar"];

interface Entrega { id: string; status: EstadoEntrega; delivered_at: string | null; purged_at: string | null }

async function cargar(owner: string, id: string) {
  const { data, error } = await db().from("editor_videos").select(VIDEO_COLS).eq("id", id).eq("owner", owner).maybeSingle();
  if (error || !data) return { video: null, entrega: null, error };
  let entrega: Entrega | null = null;
  if (data.delivery_id) {
    const { data: e } = await db().from("tool_deliveries").select("id, status, delivered_at, purged_at").eq("id", data.delivery_id).maybeSingle();
    entrega = (e as Entrega | null) ?? null;
  }
  return { video: data as VideoRow & Record<string, unknown>, entrega, error: null };
}

export async function GET(req: Request, { params }: Ctx) {
  const user = await getUser();
  if (!user) return UNAUTHORIZED();
  const { id } = await params;
  const esp = await espacioDe(user, espacioPedido(req));
  if (!esp) return NO_ESPACIO();
  if (!esp.pro) return SIN_PRO(esp.rol === "editor");
  const { video, entrega, error } = await cargar(esp.owner, id);
  if (error) return errorServidor("video GET", error);
  if (!video) return Response.json({ error: "No existe." }, { status: 404 });
  return Response.json({ video: { ...video, url: await firmarVideo(video.storage_path), entrega } });
}

// PATCH body: { espacio?, accion?: subido|aprobar|rechazar|revisar, nota?, titulo?, caption?, account_ids? }
export async function PATCH(req: Request, { params }: Ctx) {
  const user = await getUser();
  if (!user) return UNAUTHORIZED();
  const { id } = await params;
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const esp = await espacioDe(user, espacioPedido(req, body));
  if (!esp) return NO_ESPACIO();
  if (!esp.pro) return SIN_PRO(esp.rol === "editor");
  const { video, entrega, error } = await cargar(esp.owner, id);
  if (error) return errorServidor("video PATCH", error);
  if (!video) return Response.json({ error: "No existe." }, { status: 404 });
  const estado = video.status as EstadoVideo;
  const ahora = new Date().toISOString();

  // Edición de textos/cuentas: solo mientras no esté aprobado (lo aprobado ya salió a la granja con ese caption).
  const patch: Record<string, unknown> = {};
  if (body.titulo !== undefined) patch.titulo = limpiarTexto(body.titulo, MAX_TITULO);
  if (body.caption !== undefined) patch.caption = limpiarTexto(body.caption, MAX_CAPTION);
  if (body.account_ids !== undefined && video.persona_id) {
    const { data: cuentas } = await db().from("farm_accounts").select("id, handle, network, persona_id").eq("user_id", esp.owner).eq("persona_id", video.persona_id);
    patch.account_ids = filtrarCuentas(body.account_ids, (cuentas ?? []) as CuentaMin[], video.persona_id);
  }
  if (Object.keys(patch).length && estado === "aprobado") {
    return Response.json({ error: "Ya se envió a la granja. Desapruébalo primero para cambiar el texto." }, { status: 409 });
  }

  const accion = typeof body.accion === "string" && ACCIONES.includes(body.accion as AccionVideo) ? (body.accion as AccionVideo) : null;
  if (!accion) {
    if (!Object.keys(patch).length) return Response.json({ error: "Nada que cambiar." }, { status: 400 });
    const { data, error: uErr } = await db().from("editor_videos").update({ ...patch, updated_at: ahora }).eq("id", id).eq("owner", esp.owner).select(VIDEO_COLS).single();
    if (uErr) return errorServidor("video editar", uErr);
    return Response.json({ video: data });
  }
  if (!puede(esp.rol, accion === "subido" ? "subir" : "aprobar")) return NO_ESPACIO();

  const t = transicion(estado, accion, entrega?.status ?? null);
  if (!t.ok) return Response.json({ error: t.error }, { status: 409 });
  const cambios: Record<string, unknown> = { ...patch, status: t.estado, updated_at: ahora };

  if (accion === "subido") {
    const size = await tamanoArchivo(video.storage_path);
    if (size === null) return Response.json({ error: "No encontramos el archivo subido. Vuelve a subirlo." }, { status: 400 });
    if (size) cambios.bytes = size;
  } else {
    cambios.reviewed_by = user.id;
    cambios.reviewer_email = esp.email;
    cambios.reviewed_at = ahora;
    cambios.review_note = accion === "rechazar" ? limpiarTexto(body.nota, MAX_NOTA) : accion === "aprobar" ? limpiarTexto(body.nota, MAX_NOTA) : "";
  }

  if (t.cancelaEntrega && entrega) {
    const { data: borradas } = await db().from("tool_deliveries").delete().eq("id", entrega.id).eq("status", "pending_pickup").select("id");
    if (!borradas?.length) return Response.json({ error: "La granja acaba de tomar el video; ya no se puede cancelar." }, { status: 409 });
    cambios.delivery_id = null;
  }

  let nuevaEntrega: string | null = null;
  if (t.creaEntrega) {
    if (!video.persona_id) return Response.json({ error: "Este video no tiene persona: asígnale una antes de aprobarlo." }, { status: 400 });
    // Todo video que sale a la granja lleva título.
    if (!String(patch.titulo ?? video.titulo ?? "").trim()) return Response.json({ error: "Ponle un título al video antes de enviarlo." }, { status: 400 });
    const { data: persona } = await db().from("farm_personas").select("id, name, loop_id").eq("id", video.persona_id).eq("owner", esp.owner).maybeSingle();
    if (!persona) return Response.json({ error: "La persona de este video ya no existe." }, { status: 400 });
    try {
      const e = await crearEntrega({ ...video, ...patch } as VideoRow, persona);
      nuevaEntrega = e.id;
      cambios.delivery_id = e.id;
      cambios.envios = e.envio;
    } catch (e) {
      return errorServidor("crear entrega", e as Error, "No se pudo enviar a la granja.");
    }
  }

  // Condicional al estado leído: si otro lo cambió en medio, no se pisa (y se deshace la entrega recién creada).
  const { data, error: uErr } = await db().from("editor_videos").update(cambios).eq("id", id).eq("owner", esp.owner).eq("status", estado).select(VIDEO_COLS).maybeSingle();
  if (uErr || !data) {
    if (nuevaEntrega) await db().from("tool_deliveries").delete().eq("id", nuevaEntrega);
    if (uErr) return errorServidor("video transicion", uErr);
    return Response.json({ error: "Alguien cambió este video al mismo tiempo. Recarga." }, { status: 409 });
  }
  return Response.json({ video: data });
}

// DELETE: borra el video. Si la granja aún no lo recoge, se cancela el envío; si lo está descargando, se espera.
export async function DELETE(req: Request, { params }: Ctx) {
  const user = await getUser();
  if (!user) return UNAUTHORIZED();
  const { id } = await params;
  const esp = await espacioDe(user, espacioPedido(req));
  if (!esp || !puede(esp.rol, "borrar")) return NO_ESPACIO();
  if (!esp.pro) return SIN_PRO(esp.rol === "editor");
  const { video, entrega, error } = await cargar(esp.owner, id);
  if (error) return errorServidor("video DELETE", error);
  if (!video) return Response.json({ ok: true });
  if (entrega?.status === "picked") return Response.json({ error: "La granja lo está descargando; espera unos minutos." }, { status: 409 });
  if (entrega?.status === "pending_pickup") await db().from("tool_deliveries").delete().eq("id", entrega.id).eq("status", "pending_pickup");
  await db().from("editor_videos").delete().eq("id", id).eq("owner", esp.owner);
  // Si ya está en la granja, el archivo lo borra la limpieza de entregas (3 días después); si no, se borra ahora.
  if (entrega?.status !== "delivered") await db().storage.from(CLIPS_BUCKET).remove([video.storage_path]);
  return Response.json({ ok: true });
}
