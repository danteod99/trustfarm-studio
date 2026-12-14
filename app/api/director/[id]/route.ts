import { getUser, UNAUTHORIZED } from "@/app/lib/auth";
import { CLIPS_BUCKET, type JobResult } from "@/app/lib/clips";
import type { DirectorBiblia, DirectorEscena, DirectorFuente } from "@/app/lib/director-ia";
import { etasPara } from "@/app/lib/eta";
import { publicGeneration, refreshGeneration, signedUrls, type Generation } from "@/app/lib/generations";
import { MEDIA_BUCKET, supabaseAdmin } from "@/app/lib/supabase/admin";

export const dynamic = "force-dynamic";

const NOT_FOUND = () => Response.json({ error: "Proyecto no encontrado." }, { status: 404 });

// GET: devuelve el proyecto con el estado actualizado y URLs firmadas de su video de referencia,
// fotos propias subidas y todas las generaciones (imagen/video) asociadas a cada escena.
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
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
  if (!project) return NOT_FOUND();

  const escenas = (Array.isArray(project.escenas) ? project.escenas : []) as DirectorEscena[];
  const genIds = Array.from(
    new Set(
      escenas.flatMap((e) => [e.image_generation_id, e.video_generation_id]).filter((x): x is string => typeof x === "string" && !!x)
    )
  );

  let generations: Record<string, ReturnType<typeof publicGeneration>> = {};
  if (genIds.length) {
    const { data: rows } = await db
      .from("ai_generations")
      .select("*")
      .eq("user_id", user.id)
      .in("id", genIds);
    const refreshed = await Promise.all(
      ((rows ?? []) as Generation[]).map((g) => (["queued", "running", "finalizing"].includes(g.status) ? refreshGeneration(g) : g))
    );
    const [urls, etas] = await Promise.all([signedUrls(refreshed), etasPara(refreshed)]);
    generations = Object.fromEntries(refreshed.map((g) => [g.id, publicGeneration(g, urls[g.id], etas[g.id])]));
  }

  // Firma fotos personalizadas subidas por el usuario para alguna escena.
  const customPaths = escenas.map((e) => e.custom_image_path).filter((p): p is string => typeof p === "string" && !!p);
  const customImages: Record<string, string> = {};
  if (customPaths.length) {
    const { data: signed } = await db.storage.from(MEDIA_BUCKET).createSignedUrls(customPaths, 3600);
    for (const s of signed ?? []) if (s.path && s.signedUrl) customImages[s.path] = s.signedUrl;
  }

  // Firma el video de referencia (si el proyecto viene de una subida o de una descarga aún vigente).
  let refVideoUrl: string | null = null;
  const fuente = (project.fuente || {}) as DirectorFuente;
  if (fuente.tipo === "subida" && fuente.storage_path) {
    const { data } = await db.storage.from(MEDIA_BUCKET).createSignedUrl(fuente.storage_path, 3600);
    refVideoUrl = data?.signedUrl ?? null;
  } else if (fuente.tipo === "descarga" && fuente.job_id) {
    const { data: job } = await db
      .from("clip_jobs")
      .select("status, expired, result")
      .eq("id", fuente.job_id)
      .maybeSingle();
    if (job?.status === "listo" && !job.expired && job.result) {
      const clips = (job.result as JobResult).clips || [];
      const clip = clips.find((c) => c.index === fuente.clip_index) || clips[0];
      if (clip?.file) {
        const { data } = await db.storage.from(CLIPS_BUCKET).createSignedUrl(clip.file, 3600);
        refVideoUrl = data?.signedUrl ?? null;
      }
    }
  }

  return Response.json({ project, generations, customImages, refVideoUrl });
}

// PATCH: guarda cambios del usuario en título, Biblia o prompts/frases de escenas.
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await getUser();
  if (!user) return UNAUTHORIZED();
  const { id } = await ctx.params;
  const db = supabaseAdmin();

  const { data: existing } = await db
    .from("ai_director_projects")
    .select("id, titulo, biblia, escenas")
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();
  if (!existing) return NOT_FOUND();

  const body = (await req.json().catch(() => ({}))) as {
    titulo?: unknown;
    biblia?: Partial<DirectorBiblia>;
    escenas?: Partial<DirectorEscena>[];
  };

  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (typeof body.titulo === "string" && body.titulo.trim()) {
    patch.titulo = body.titulo.trim().slice(0, 160);
  }
  if (body.biblia && typeof body.biblia === "object") {
    const cur = (existing.biblia || {}) as DirectorBiblia;
    patch.biblia = {
      personaje: typeof body.biblia.personaje === "string" ? body.biblia.personaje.slice(0, 800) : cur.personaje || "",
      escenario: typeof body.biblia.escenario === "string" ? body.biblia.escenario.slice(0, 800) : cur.escenario || "",
      estilo: typeof body.biblia.estilo === "string" ? body.biblia.estilo.slice(0, 600) : cur.estilo || "",
      objetos_clave: typeof body.biblia.objetos_clave === "string" ? body.biblia.objetos_clave.slice(0, 800) : cur.objetos_clave || "",
      realismo: typeof body.biblia.realismo === "string" ? body.biblia.realismo.slice(0, 800) : cur.realismo || "",
      negativos: typeof body.biblia.negativos === "string" ? body.biblia.negativos.slice(0, 600) : cur.negativos || "",
    };
  }
  if (Array.isArray(body.escenas)) {
    const curEscenas = (Array.isArray(existing.escenas) ? existing.escenas : []) as DirectorEscena[];
    patch.escenas = curEscenas.map((cur, idx) => {
      const upd = body.escenas?.[idx];
      if (!upd || typeof upd !== "object") return cur;
      return {
        ...cur,
        titulo: typeof upd.titulo === "string" ? upd.titulo.slice(0, 120) : cur.titulo,
        resumen_es: typeof upd.resumen_es === "string" ? upd.resumen_es.slice(0, 500) : cur.resumen_es,
        frase_hook: typeof upd.frase_hook === "string" ? upd.frase_hook.slice(0, 240) : cur.frase_hook,
        prompt_imagen: typeof upd.prompt_imagen === "string" ? upd.prompt_imagen.slice(0, 1950) : cur.prompt_imagen,
        prompt_video: typeof upd.prompt_video === "string" ? upd.prompt_video.slice(0, 1950) : cur.prompt_video,
        dialogo: typeof upd.dialogo === "string" ? upd.dialogo.slice(0, 280) : cur.dialogo,
      };
    });
  }

  const { data: updated, error } = await db
    .from("ai_director_projects")
    .update(patch)
    .eq("id", id)
    .eq("user_id", user.id)
    .select("*")
    .single();
  if (error || !updated) return Response.json({ error: "No se pudieron guardar los cambios." }, { status: 500 });
  return Response.json({ project: updated });
}

export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await getUser();
  if (!user) return UNAUTHORIZED();
  const { id } = await ctx.params;
  const db = supabaseAdmin();
  await db.from("ai_director_projects").delete().eq("id", id).eq("user_id", user.id);
  return Response.json({ ok: true });
}
