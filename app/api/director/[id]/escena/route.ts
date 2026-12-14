import { getUser, isAdminEmail, UNAUTHORIZED } from "@/app/lib/auth";
import type { Aspect, Resolution } from "@/app/lib/catalog";
import { getBalance } from "@/app/lib/credits";
import { prepararPromptEscena, type DirectorBiblia, type DirectorConfig, type DirectorEscena } from "@/app/lib/director-ia";
import { etasPara } from "@/app/lib/eta";
import { publicGeneration, signedUrls, startGeneration } from "@/app/lib/generations";
import { MEDIA_BUCKET, supabaseAdmin } from "@/app/lib/supabase/admin";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const MAX_FOTO_BYTES = 5 * 1024 * 1024;
const FOTO_MIMES = new Set(["image/jpeg", "image/png", "image/webp"]);

// POST: ejecuta una acción sobre una escena concreta del proyecto del Director IA:
//  - "imagen": genera el primer cuadro con el modelo de imagen elegido (Nano Banana / Foto Flash / etc.)
//  - "foto_propia": adjunta una foto real del usuario como primer cuadro de esa escena
//  - "video": anima la escena usando la imagen aprobada (o sin imagen si se elige usarImagen: false)
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await getUser();
  if (!user) return UNAUTHORIZED();
  const { id } = await ctx.params;
  const db = supabaseAdmin();

  const { data: project } = await db
    .from("ai_director_projects")
    .select("*")
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();
  if (!project) return Response.json({ error: "Proyecto no encontrado." }, { status: 404 });

  const body = (await req.json().catch(() => ({}))) as {
    escenaIndex?: unknown;
    accion?: unknown;
    model?: unknown;
    aspect?: unknown;
    duration?: unknown;
    resolution?: unknown;
    prompt?: unknown;
    usarImagen?: unknown;
    customImage?: { data?: unknown; mime?: unknown };
  };

  const escenas = (Array.isArray(project.escenas) ? project.escenas : []) as DirectorEscena[];
  const idx = Number(body.escenaIndex);
  if (!Number.isInteger(idx) || idx < 0 || idx >= escenas.length) {
    return Response.json({ error: "Escena inválida." }, { status: 400 });
  }

  const escena = { ...escenas[idx] };
  const biblia = (project.biblia || {}) as DirectorBiblia;
  const config = (project.config || {}) as DirectorConfig;
  const free = isAdminEmail(user.email);

  if (body.accion === "foto_propia") {
    const dataB64 = typeof body.customImage?.data === "string" ? body.customImage.data : "";
    const mime = typeof body.customImage?.mime === "string" ? body.customImage.mime : "";
    if (!dataB64 || !FOTO_MIMES.has(mime)) {
      return Response.json({ error: "Sube una foto JPG, PNG o WEBP válida." }, { status: 400 });
    }
    const buf = Buffer.from(dataB64, "base64");
    if (buf.byteLength > MAX_FOTO_BYTES) {
      return Response.json({ error: "La foto pesa más de 5 MB." }, { status: 400 });
    }
    const ext = mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : "jpg";
    const path = `director/${user.id}/${id}-escena-${idx + 1}-${Date.now()}.${ext}`;
    const { error: upErr } = await db.storage.from(MEDIA_BUCKET).upload(path, buf, { contentType: mime, upsert: true });
    if (upErr) return Response.json({ error: "No se pudo guardar tu foto." }, { status: 500 });

    escena.custom_image_path = path;
    escena.image_generation_id = null;
    const nextEscenas = escenas.map((e, i) => (i === idx ? escena : e));
    await db
      .from("ai_director_projects")
      .update({ escenas: nextEscenas, updated_at: new Date().toISOString() })
      .eq("id", id)
      .eq("user_id", user.id);

    const { data: signed } = await db.storage.from(MEDIA_BUCKET).createSignedUrl(path, 3600);
    return Response.json({ escenas: nextEscenas, customImageUrl: signed?.signedUrl ?? null, path });
  }

  if (body.accion === "imagen") {
    const promptEditado = typeof body.prompt === "string" && body.prompt.trim() ? body.prompt.trim() : escena.prompt_imagen;
    const prompt = prepararPromptEscena(promptEditado, biblia.negativos);
    const model = typeof body.model === "string" && body.model ? body.model : "nano-banana-2";
    const aspect = (typeof body.aspect === "string" ? body.aspect : config.aspecto || "9:16") as Aspect;

    const result = await startGeneration(user.id, free, {
      model,
      prompt,
      aspect,
      characterId: config.character_id,
      styleId: config.style_id,
    });
    if (!result.ok) return Response.json({ error: result.error }, { status: result.status });

    escena.prompt_imagen = promptEditado.slice(0, 1950);
    escena.image_generation_id = result.generation.id;
    escena.custom_image_path = null;
    const nextEscenas = escenas.map((e, i) => (i === idx ? escena : e));
    await db
      .from("ai_director_projects")
      .update({ escenas: nextEscenas, updated_at: new Date().toISOString() })
      .eq("id", id)
      .eq("user_id", user.id);

    const [urls, etas] = await Promise.all([signedUrls([result.generation]), etasPara([result.generation])]);
    return Response.json({
      generation: publicGeneration(result.generation, urls[result.generation.id], etas[result.generation.id]),
      escenas: nextEscenas,
      balance: await getBalance(user.id),
    });
  }

  if (body.accion === "video") {
    const promptEditado = typeof body.prompt === "string" && body.prompt.trim() ? body.prompt.trim() : escena.prompt_video;
    const prompt = prepararPromptEscena(promptEditado, biblia.negativos);
    const model = typeof body.model === "string" && body.model ? body.model : "veo-fast";
    const aspect = (typeof body.aspect === "string" ? body.aspect : config.aspecto || "9:16") as Aspect;
    const duration = Number(body.duration) || escena.duracion_seg || 8;
    const resolution = (typeof body.resolution === "string" ? body.resolution : "720p") as Resolution;
    const usarImagen = body.usarImagen !== false;

    let fromGeneration: string | undefined;
    let image: { data: string; mime: string } | undefined;

    if (usarImagen) {
      if (escena.image_generation_id) {
        fromGeneration = escena.image_generation_id;
      } else if (escena.custom_image_path) {
        const { data: blob } = await db.storage.from(MEDIA_BUCKET).download(escena.custom_image_path);
        if (blob) {
          const buf = Buffer.from(await blob.arrayBuffer());
          image = { data: buf.toString("base64"), mime: blob.type || "image/jpeg" };
        }
      }
    }

    const result = await startGeneration(user.id, free, {
      model,
      prompt,
      aspect,
      duration,
      resolution,
      fromGeneration,
      image,
      characterId: config.character_id,
      styleId: config.style_id,
    });
    if (!result.ok) return Response.json({ error: result.error }, { status: result.status });

    escena.prompt_video = promptEditado.slice(0, 1950);
    escena.video_generation_id = result.generation.id;
    const nextEscenas = escenas.map((e, i) => (i === idx ? escena : e));
    await db
      .from("ai_director_projects")
      .update({ escenas: nextEscenas, updated_at: new Date().toISOString() })
      .eq("id", id)
      .eq("user_id", user.id);

    const [urls, etas] = await Promise.all([signedUrls([result.generation]), etasPara([result.generation])]);
    return Response.json({
      generation: publicGeneration(result.generation, urls[result.generation.id], etas[result.generation.id]),
      escenas: nextEscenas,
      balance: await getBalance(user.id),
    });
  }

  return Response.json({ error: "Acción no válida." }, { status: 400 });
}
