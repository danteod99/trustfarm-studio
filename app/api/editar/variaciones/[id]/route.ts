import { getUser, UNAUTHORIZED } from "@/app/lib/auth";
import { CLIPS_BUCKET, reembolsarClip } from "@/app/lib/clips";
import { supabaseAdmin } from "@/app/lib/supabase/admin";
import type { VariacionesResultado } from "@/app/lib/variaciones-nube";

export const dynamic = "force-dynamic";

const NOT_FOUND = () => Response.json({ error: "Trabajo no encontrado." }, { status: 404 });

// GET: detalle de un trabajo de variaciones con enlaces firmados (1 h).
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await getUser();
  if (!user?.email) return UNAUTHORIZED();
  const { id } = await ctx.params;
  const db = supabaseAdmin();
  const { data: job } = await db
    .from("clip_jobs")
    .select("id, created_at, finished_at, nombre, status, progress, error, options, result, expired, user_email")
    .eq("id", id)
    .maybeSingle();
  if (!job || job.user_email !== user.email.toLowerCase()) return NOT_FOUND();

  const res = job.result as VariacionesResultado | null;
  const items = res?.items || [];
  const signedMap = new Map<string, string>();
  if (!job.expired && items.length) {
    const paths = items.map((i) => i.file).filter(Boolean);
    if (paths.length) {
      const { data: signed } = await db.storage.from(CLIPS_BUCKET).createSignedUrls(paths, 3600);
      for (const s of signed || []) {
        if (s.path && s.signedUrl) signedMap.set(s.path, s.signedUrl);
      }
    }
  }

  const o = (job.options || {}) as Record<string, unknown>;
  return Response.json({
    job: {
      ...job,
      options: o.logo_b64 ? { ...o, logo_b64: true } : o,
      result: res ? { ...res, items: items.map((it) => ({ ...it, url: signedMap.get(it.file) || "" })) } : null,
    },
  });
}

// DELETE: borra un lote y sus archivos en Storage. Si no se procesó, devuelve créditos.
export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await getUser();
  if (!user?.email) return UNAUTHORIZED();
  const { id } = await ctx.params;
  const db = supabaseAdmin();
  const { data: job } = await db
    .from("clip_jobs")
    .select("id, user_email, status, result, options")
    .eq("id", id)
    .maybeSingle();
  if (!job || job.user_email !== user.email.toLowerCase()) return NOT_FOUND();
  if (job.status === "procesando") {
    return Response.json({ error: "Espera a que termine de procesar en el servidor." }, { status: 409 });
  }
  if (["subiendo", "pendiente", "error"].includes(job.status)) {
    await reembolsarClip(job, "variaciones canceladas antes de procesarse");
  }
  const res = job.result as VariacionesResultado | null;
  const paths = (res?.items || []).map((i) => i.file).filter(Boolean);
  if (paths.length) await db.storage.from(CLIPS_BUCKET).remove(paths);
  await db.from("clip_jobs").delete().eq("id", id);
  return Response.json({ ok: true });
}
