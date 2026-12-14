import { randomUUID } from "crypto";
import { getUser, isAdminEmail, UNAUTHORIZED } from "@/app/lib/auth";
import { CLIPS_BUCKET, type JobResult } from "@/app/lib/clips";
import { addCredits, chargeCredits, getBalance } from "@/app/lib/credits";
import {
  DIRECTOR_MAX_BYTES,
  normalizarConfigDirector,
  type DirectorFuente,
  type PresetContext,
} from "@/app/lib/director-ia";
import { EDITAR_PRECIOS } from "@/app/lib/editar";
import { getPreset } from "@/app/lib/presets";
import { ProviderError } from "@/app/lib/providers/gemini";
import { analizarConDirectorGemini } from "@/app/lib/providers/gemini-director";
import { MEDIA_BUCKET, supabaseAdmin } from "@/app/lib/supabase/admin";

export const dynamic = "force-dynamic";
// Subida del MP4 a Gemini File API + procesamiento + generación de guion estructurado.
export const maxDuration = 120;

export async function POST(req: Request) {
  const user = await getUser();
  if (!user?.email) return UNAUTHORIZED();
  if (!process.env.GEMINI_API_KEY) {
    return Response.json({ error: "El Director IA no está configurado todavía." }, { status: 503 });
  }

  const body = (await req.json().catch(() => ({}))) as {
    fuente?: Record<string, unknown>;
    config?: Record<string, unknown>;
  };

  const config = normalizarConfigDirector(body.config ?? {});
  const rawFuente = (body.fuente ?? {}) as Record<string, unknown>;
  const tipoFuente = rawFuente.tipo === "descarga" || rawFuente.tipo === "subida" ? rawFuente.tipo : "idea";

  if (tipoFuente === "idea" && config.adaptacion.length < 6) {
    return Response.json(
      { error: "Describe la idea o pega/sube un video de referencia para que el Director IA trabaje." },
      { status: 400 }
    );
  }

  const db = supabaseAdmin();
  let videoBytes: Buffer | undefined;
  let videoMime = "video/mp4";
  const fuente: DirectorFuente = { tipo: tipoFuente };

  if (tipoFuente === "descarga") {
    const jobId = typeof rawFuente.job_id === "string" ? rawFuente.job_id.trim() : "";
    if (!jobId) return Response.json({ error: "Falta el video de referencia descargado." }, { status: 400 });
    const { data: job } = await db
      .from("clip_jobs")
      .select("id, user_email, status, expired, options, result")
      .eq("id", jobId)
      .maybeSingle();
    if (!job || job.user_email !== user.email.toLowerCase()) {
      return Response.json({ error: "Video de referencia no encontrado." }, { status: 404 });
    }
    if (job.status !== "listo" || job.expired) {
      return Response.json({ error: "El video de referencia aún no está listo o ya venció." }, { status: 409 });
    }
    const result = job.result as JobResult | null;
    const clips = result?.clips || [];
    const wantedIdx = Number(rawFuente.clip_index);
    const clip = (Number.isFinite(wantedIdx) ? clips.find((c) => c.index === wantedIdx) : null) || clips[0];
    if (!clip?.file) {
      return Response.json({ error: "La descarga no contiene ningún video utilizable." }, { status: 400 });
    }
    const { data: blob, error: dlErr } = await db.storage.from(CLIPS_BUCKET).download(clip.file);
    if (dlErr || !blob) {
      return Response.json({ error: "No se pudo leer el video de referencia desde el almacenamiento." }, { status: 500 });
    }
    const buf = Buffer.from(await blob.arrayBuffer());
    if (buf.byteLength > DIRECTOR_MAX_BYTES) {
      return Response.json({ error: "El video de referencia supera el límite de 80 MB." }, { status: 400 });
    }
    videoBytes = buf;
    const opts = (job.options || {}) as { red?: "tiktok" | "instagram"; url?: string };
    fuente.job_id = job.id;
    fuente.clip_index = clip.index;
    fuente.red = opts.red || "tiktok";
    fuente.url = opts.url;
    fuente.caption = clip.titulo || undefined;
  } else if (tipoFuente === "subida") {
    const path = typeof rawFuente.storage_path === "string" ? rawFuente.storage_path.trim() : "";
    if (!path.startsWith(`director/${user.id}/`) || path.includes("..")) {
      return Response.json({ error: "Ruta de video inválida." }, { status: 400 });
    }
    const { data: blob, error: dlErr } = await db.storage.from(MEDIA_BUCKET).download(path);
    if (dlErr || !blob) {
      return Response.json({ error: "No se encontró el video subido. Vuelve a subirlo." }, { status: 404 });
    }
    const buf = Buffer.from(await blob.arrayBuffer());
    if (buf.byteLength > DIRECTOR_MAX_BYTES) {
      return Response.json({ error: "El video supera el límite de 80 MB." }, { status: 400 });
    }
    videoBytes = buf;
    videoMime = blob.type || (path.endsWith(".webm") ? "video/webm" : path.endsWith(".mov") ? "video/quicktime" : "video/mp4");
    fuente.storage_path = path;
  }

  // Resuelve presets opcionales (personaje / estilo guardados en Studio).
  const presets: PresetContext = {};
  if (config.character_id) {
    const c = await getPreset(user.id, config.character_id);
    if (c && c.kind === "character") presets.character = { name: c.name, description: c.description };
  }
  if (config.style_id) {
    const s = await getPreset(user.id, config.style_id);
    if (s && s.kind === "style") presets.style = { name: s.name, description: s.description };
  }

  const admin = isAdminEmail(user.email);
  const cost = admin ? 0 : EDITAR_PRECIOS.directorAnalizar;
  const ref = `director:${randomUUID()}`;
  if (cost) {
    const charged = await chargeCredits(user.id, cost, "director:analizar", ref);
    if (!charged.ok) {
      const error = charged.insufficient
        ? `Créditos insuficientes: el análisis del Director IA cuesta ${cost} créditos. Recarga en /creditos.`
        : charged.error;
      return Response.json({ error, insufficient: !!charged.insufficient }, { status: charged.insufficient ? 402 : 500 });
    }
  }

  try {
    const resultado = await analizarConDirectorGemini({ videoBytes, videoMime, config, fuente, presets });
    const { data: project, error: insErr } = await db
      .from("ai_director_projects")
      .insert({
        user_id: user.id,
        titulo: resultado.titulo,
        fuente,
        config,
        analisis: resultado.analisis,
        biblia: resultado.biblia,
        escenas: resultado.escenas,
        status: "listo",
      })
      .select("*")
      .single();

    if (insErr || !project) {
      if (cost) {
        await addCredits(user.id, cost, "refund", `refund:${ref}`, { motivo: "error al guardar proyecto" }).catch(() => {});
      }
      const msg = insErr?.message?.includes("ai_director_projects")
        ? "Falta aplicar la migración SQL 21_director_ia.sql en Supabase. No se cobró nada."
        : "No se pudo guardar el proyecto. Se devolvieron tus créditos.";
      return Response.json({ error: msg }, { status: 500 });
    }

    return Response.json({ project, cost, balance: await getBalance(user.id) });
  } catch (e) {
    if (cost) {
      await addCredits(user.id, cost, "refund", `refund:${ref}`, { motivo: "error en Director IA Gemini" }).catch(() => {});
    }
    const msg =
      e instanceof ProviderError
        ? e.message
        : "No se pudo analizar el video en este momento. Se devolvieron tus créditos.";
    return Response.json({ error: msg }, { status: e instanceof ProviderError && e.blocked ? 400 : 502 });
  }
}
