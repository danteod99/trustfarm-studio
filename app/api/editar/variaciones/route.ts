import { randomBytes, randomUUID } from "crypto";
import { getUser, isAdminEmail, UNAUTHORIZED } from "@/app/lib/auth";
import { CLIPS_BUCKET, reembolsarClip, trustclipOrigin, type CobroClip } from "@/app/lib/clips";
import { addCredits, chargeCredits } from "@/app/lib/credits";
import { EDITAR_PRECIOS } from "@/app/lib/editar";
import { esPro } from "@/app/lib/pro";
import { supabaseAdmin } from "@/app/lib/supabase/admin";
import {
  calcularCobroVariaciones,
  limiteDiarioVariaciones,
  parseOpcionesVariaciones,
  type VariacionesResultado,
} from "@/app/lib/variaciones-nube";

export const dynamic = "force-dynamic";

const COLS = "id, created_at, updated_at, finished_at, nombre, status, progress, error, options, result, expired, input_bytes";

// GET: historial de lotes de Variaciones únicas en la nube (últimos 30), con reembolso automático y URLs firmadas.
export async function GET() {
  const user = await getUser();
  if (!user?.email) return UNAUTHORIZED();
  const db = supabaseAdmin();
  const email = user.email.toLowerCase();
  const admin = isAdminEmail(user.email);
  const pro = esPro(user);

  const { data, error } = await db
    .from("clip_jobs")
    .select(COLS)
    .eq("user_email", email)
    .eq("options->>tipo", "variaciones")
    .order("created_at", { ascending: false })
    .limit(30);

  if (error) return Response.json({ error: "No se pudieron cargar tus variaciones." }, { status: 500 });
  const jobs = data ?? [];

  for (const j of jobs) {
    if (j.status === "error" && (await reembolsarClip(j, "variaciones en la nube falló"))) {
      const cobro = (j.options as { cobro?: CobroClip } | null)?.cobro;
      if (cobro) cobro.reembolsado = true;
    }
  }

  // Firma en un solo batch los videos listos (incluso de trabajos aún en proceso, para vista incremental).
  const paths: string[] = [];
  for (const j of jobs) {
    if (j.expired || !["procesando", "listo"].includes(j.status)) continue;
    const res = j.result as VariacionesResultado | null;
    for (const it of res?.items || []) {
      if (it?.file) paths.push(it.file);
    }
  }
  const signedMap = new Map<string, string>();
  if (paths.length) {
    const { data: signed } = await db.storage.from(CLIPS_BUCKET).createSignedUrls(paths, 3600);
    for (const s of signed || []) {
      if (s.path && s.signedUrl) signedMap.set(s.path, s.signedUrl);
    }
  }

  const livianos = jobs.map((j) => {
    const o = (j.options || {}) as Record<string, unknown>;
    const cleanOpts = o.logo_b64 ? { ...o, logo_b64: true } : o;
    const res = j.result as VariacionesResultado | null;
    const items = (res?.items || []).map((it) => ({
      ...it,
      url: !j.expired && it.file ? (signedMap.get(it.file) || "") : "",
    }));
    return {
      ...j,
      options: cleanOpts,
      result: res ? { ...res, items } : null,
    };
  });

  return Response.json({
    jobs: livianos,
    activo: !!trustclipOrigin(),
    esPro: pro,
    esAdmin: admin,
    limite: limiteDiarioVariaciones({ esAdmin: admin, esPro: pro }),
    precioRender: EDITAR_PRECIOS.variacionesNube,
    precioSubs: EDITAR_PRECIOS.transcripcion,
  });
}

// POST: valida Pro/créditos + tope diario, crea el trabajo en clip_jobs y devuelve URL de subida directa al VPS.
export async function POST(req: Request) {
  const user = await getUser();
  if (!user?.email) return UNAUTHORIZED();
  const origin = trustclipOrigin();
  if (!origin) {
    return Response.json({ error: "El servidor de video en la nube todavía no está configurado." }, { status: 503 });
  }

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const parsed = parseOpcionesVariaciones(body);
  if (!parsed.ok) return Response.json({ error: parsed.error }, { status: 400 });
  const opts = parsed.data;

  const admin = isAdminEmail(user.email);
  const pro = esPro(user);
  const email = user.email.toLowerCase();
  const db = supabaseAdmin();

  const limite = limiteDiarioVariaciones({ esAdmin: admin, esPro: pro });
  if (limite !== null) {
    const since = new Date(Date.now() - 86_400_000).toISOString();
    const { count } = await db
      .from("clip_jobs")
      .select("id", { count: "exact", head: true })
      .eq("user_email", email)
      .eq("options->>tipo", "variaciones")
      .gte("created_at", since)
      .neq("status", "error");
    if ((count || 0) >= limite) {
      return Response.json(
        {
          error: pro
            ? `Llegaste al tope de ${limite} lotes de variaciones en las últimas 24 h.`
            : `Llegaste al límite de ${limite} lotes diarios. Activa Pro para subir a 20/día sin costo por render.`,
        },
        { status: 429 },
      );
    }
  }

  const creditos = calcularCobroVariaciones({ esAdmin: admin, esPro: pro, subsOn: opts.subsOn });
  const ref = `variaciones:${randomUUID()}`;
  if (creditos > 0) {
    const r = await chargeCredits(user.id, creditos, "editar:variaciones", ref);
    if (!r.ok) {
      const error = r.insufficient
        ? `Créditos insuficientes: este lote cuesta ${creditos} créditos. Recarga en /creditos.`
        : r.error;
      return Response.json({ error, insufficient: !!r.insufficient }, { status: r.insufficient ? 402 : 500 });
    }
  }

  const cobro: CobroClip = { creditos, ref, user_id: user.id };
  const token = randomBytes(24).toString("hex");
  const { data: job, error } = await db
    .from("clip_jobs")
    .insert({
      user_email: email,
      user_id: user.id,
      nombre: opts.nombre,
      status: "subiendo",
      progress: "Subiendo video al servidor",
      upload_token: token,
      options: { ...opts, origen: "trustfarm", cobro },
    })
    .select(COLS)
    .single();

  if (error || !job) {
    if (creditos > 0) {
      await addCredits(user.id, creditos, "refund", `refund:${ref}`, { motivo: "error creando trabajo variaciones" }).catch(() => {});
    }
    return Response.json({ error: "No se pudo crear el trabajo de variaciones." }, { status: 500 });
  }

  return Response.json({
    job,
    uploadUrl: `${origin}/upload/${job.id}?ext=${opts.ext}`,
    uploadToken: token,
  });
}
