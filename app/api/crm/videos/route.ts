import { getUser, UNAUTHORIZED } from "@/app/lib/auth";
import { CLIPS_BUCKET } from "@/app/lib/clips";
import {
  ESTADOS_VIDEO, MAX_CAPTION, MAX_TITULO, MAX_VIDEO_MB, extDeMime, filtrarCuentas, limpiarTexto, puede, rutaVideo,
  type CuentaMin, type EstadoVideo,
} from "@/app/lib/crm-core";
import { NO_ESPACIO, VIDEO_COLS, db, errorServidor, espacioDe, espacioPedido } from "@/app/lib/crm";
import { SIN_PRO } from "@/app/lib/pro";

export const dynamic = "force-dynamic";

// GET /api/crm/videos?espacio=&estado=: videos de la granja (más nuevos primero) con el estado de su entrega y URL firmada (1 h).
export async function GET(req: Request) {
  const user = await getUser();
  if (!user) return UNAUTHORIZED();
  const esp = await espacioDe(user, espacioPedido(req));
  if (!esp) return NO_ESPACIO();
  if (!esp.pro) return SIN_PRO(esp.rol === "editor");
  const estado = new URL(req.url).searchParams.get("estado");
  let q = db().from("editor_videos").select(VIDEO_COLS).eq("owner", esp.owner).order("created_at", { ascending: false }).limit(150);
  if (estado && ESTADOS_VIDEO.includes(estado as EstadoVideo)) q = q.eq("status", estado);
  else q = q.neq("status", "subiendo");
  const { data, error } = await q;
  if (error) return errorServidor("videos GET", error);
  const videos = data ?? [];
  const entregaIds = videos.map((v) => v.delivery_id).filter((x): x is string => !!x);
  const entregas = new Map<string, { status: string; delivered_at: string | null; purged_at: string | null; picked_by: string | null }>();
  if (entregaIds.length) {
    const { data: ents } = await db().from("tool_deliveries").select("id, status, delivered_at, purged_at, picked_by").in("id", entregaIds);
    for (const e of ents ?? []) entregas.set(e.id, e);
  }
  const { data: signed } = videos.length
    ? await db().storage.from(CLIPS_BUCKET).createSignedUrls(videos.map((v) => v.storage_path), 3600)
    : { data: [] };
  const url = new Map((signed ?? []).filter((s) => s.signedUrl && s.path).map((s) => [s.path as string, s.signedUrl]));
  // Pulso del desktop del dueño (migración 10): para avisar si la granja está apagada.
  const { data: pulso } = await db().from("desktop_pulse").select("last_seen").eq("owner", esp.owner).order("last_seen", { ascending: false }).limit(1);
  return Response.json({
    rol: esp.rol,
    desktop_visto: pulso?.[0]?.last_seen ?? null,
    videos: videos.map((v) => ({ ...v, url: url.get(v.storage_path) ?? null, entrega: v.delivery_id ? entregas.get(v.delivery_id) ?? null : null })),
  });
}

// POST: registra un video nuevo y devuelve una URL firmada para subirlo directo al bucket (sin pasar por Vercel).
// body: { espacio?, persona_id, account_ids[], titulo, caption, content_type, bytes }
export async function POST(req: Request) {
  const user = await getUser();
  if (!user) return UNAUTHORIZED();
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const esp = await espacioDe(user, espacioPedido(req, body));
  if (!esp || !puede(esp.rol, "subir")) return NO_ESPACIO();
  if (!esp.pro) return SIN_PRO(esp.rol === "editor");

  const mime = typeof body.content_type === "string" ? body.content_type : "";
  if (!extDeMime(mime)) return Response.json({ error: "Sube un video MP4, MOV, M4V o WebM." }, { status: 400 });
  const bytes = Number(body.bytes);
  if (!Number.isFinite(bytes) || bytes <= 0) return Response.json({ error: "Archivo vacío." }, { status: 400 });
  if (bytes > MAX_VIDEO_MB * 1024 * 1024) return Response.json({ error: `El video pesa más de ${MAX_VIDEO_MB} MB.` }, { status: 400 });

  const personaId = typeof body.persona_id === "string" ? body.persona_id : "";
  const { data: persona } = await db().from("farm_personas").select("id").eq("id", personaId).eq("owner", esp.owner).maybeSingle();
  if (!persona) return Response.json({ error: "Elige la persona a la que va el video." }, { status: 400 });
  const { data: cuentas } = await db().from("farm_accounts").select("id, handle, network, persona_id").eq("user_id", esp.owner).eq("persona_id", personaId);
  const accountIds = filtrarCuentas(body.account_ids, (cuentas ?? []) as CuentaMin[], personaId);

  const id = crypto.randomUUID();
  const path = rutaVideo(esp.owner, id, mime);
  const { data, error } = await db().from("editor_videos").insert({
    id, owner: esp.owner, uploaded_by: user.id, uploader_email: esp.email, persona_id: personaId, account_ids: accountIds,
    titulo: limpiarTexto(body.titulo, MAX_TITULO), caption: limpiarTexto(body.caption, MAX_CAPTION),
    storage_path: path, content_type: mime, bytes, status: "subiendo",
  }).select(VIDEO_COLS).single();
  if (error) return errorServidor("videos POST", error);
  const { data: up, error: upErr } = await db().storage.from(CLIPS_BUCKET).createSignedUploadUrl(path);
  if (upErr || !up) {
    await db().from("editor_videos").delete().eq("id", id);
    return errorServidor("videos upload url", upErr, "No se pudo preparar la subida.");
  }
  return Response.json({ video: data, subida: { url: up.signedUrl, token: up.token, path } });
}
