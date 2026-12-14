import { randomUUID } from "crypto";
import { getUser, UNAUTHORIZED } from "@/app/lib/auth";
import { DIRECTOR_MAX_BYTES } from "@/app/lib/director-ia";
import { MEDIA_BUCKET, supabaseAdmin } from "@/app/lib/supabase/admin";

export const dynamic = "force-dynamic";

const VIDEO_MIMES: Record<string, string> = {
  "video/mp4": "mp4",
  "video/quicktime": "mov",
  "video/webm": "webm",
};

// POST: firma una URL de subida directa a Supabase Storage (`ai-media/director/<userId>/...`)
// para subir un video de referencia MP4/MOV/WEBM sin chocar con el límite de 4.5 MB de Vercel.
export async function POST(req: Request) {
  const user = await getUser();
  if (!user) return UNAUTHORIZED();

  const body = (await req.json().catch(() => ({}))) as { contentType?: unknown; bytes?: unknown };
  const contentType = typeof body.contentType === "string" ? body.contentType.split(";")[0].trim().toLowerCase() : "video/mp4";
  const ext = VIDEO_MIMES[contentType];
  if (!ext) {
    return Response.json({ error: "Sube un video MP4, MOV o WEBM." }, { status: 400 });
  }
  const bytes = Number(body.bytes) || 0;
  if (bytes <= 0 || bytes > DIRECTOR_MAX_BYTES) {
    return Response.json(
      { error: `El video debe pesar menos de ${Math.round(DIRECTOR_MAX_BYTES / 1024 / 1024)} MB.` },
      { status: 400 }
    );
  }

  const path = `director/${user.id}/${randomUUID()}.${ext}`;
  const { data, error } = await supabaseAdmin().storage.from(MEDIA_BUCKET).createSignedUploadUrl(path);
  if (error || !data?.signedUrl) {
    return Response.json({ error: "No se pudo preparar la subida del video." }, { status: 500 });
  }
  return Response.json({ path, signedUrl: data.signedUrl, contentType });
}
