import { FORBIDDEN, getUser, isAdminEmail } from "@/app/lib/auth";
import { supabaseAdmin } from "@/app/lib/supabase/admin";
import { PRO_MESES, activarPro, quitarPro, readPro } from "@/app/lib/pro-core";
import { acreditarMesesPro, guardarPro } from "@/app/lib/pro";

export const dynamic = "force-dynamic";

// Admin: activar, extender o quitar TrustFarm Studio Pro (se cobra por WhatsApp; aquí solo se marca).
// body: { userId, accion: "activar" | "quitar", meses?: 1|3|6|12|null (null = sin vencimiento) }
export async function POST(req: Request) {
  const admin = await getUser();
  if (!admin || !isAdminEmail(admin.email)) return FORBIDDEN();
  const b = (await req.json().catch(() => ({}))) as { userId?: unknown; accion?: unknown; meses?: unknown };
  const userId = typeof b.userId === "string" ? b.userId : "";
  const db = supabaseAdmin();
  const { data, error } = await db.auth.admin.getUserById(userId);
  if (error || !data.user) return Response.json({ error: "Usuario no encontrado." }, { status: 404 });
  const prev = readPro(data.user.app_metadata);

  if (b.accion === "quitar") {
    if (!prev) return Response.json({ ok: true, pro: null });
    const pro = quitarPro(prev, admin.email!);
    await guardarPro(userId, pro);
    return Response.json({ ok: true, pro: null });
  }
  if (b.accion !== "activar") return Response.json({ error: "Acción no válida." }, { status: 400 });
  const meses = b.meses === null ? null : Number(b.meses);
  if (!(PRO_MESES as readonly (number | null)[]).includes(meses)) return Response.json({ error: "Duración no válida." }, { status: 400 });

  const pro = activarPro(prev, meses, admin.email!);
  try {
    await guardarPro(userId, pro);
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 500 });
  }
  // Créditos del primer mes ahora mismo (no espera a que el cliente entre a la web).
  const meses_acreditados = await acreditarMesesPro({ id: userId, app_metadata: { ...data.user.app_metadata, studio_pro: pro } });
  return Response.json({ ok: true, pro: { hasta: pro.hasta }, meses_acreditados });
}
