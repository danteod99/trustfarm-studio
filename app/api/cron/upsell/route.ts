import { supabaseAdmin } from "@/app/lib/supabase/admin";
import { getBalance } from "@/app/lib/credits";
import { PACK_PRUEBA } from "@/app/lib/catalog";
import { BRAND } from "@/app/lib/brand";
import { PASOS, asuntoPaso, urlBaja } from "@/app/lib/upsell";

export const maxDuration = 120;

// Secuencia de correos de upsell para quienes compraron la oferta de $1 (días 0, 1, 3 y 7).
// Solo envía si UPSELL_EMAILS=1 (y hay BREVO_API_KEY); si no, responde qué enviaría (simulacro).
// Un correo por usuario y por corrida; corre cada hora (vercel.json) para que el del día 0 salga a los ~15 min.
export async function GET(req: Request) {
  if (req.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) {
    return new Response("unauthorized", { status: 401 });
  }
  const real = process.env.UPSELL_EMAILS === "1" && !!process.env.BREVO_API_KEY;
  const db = supabaseAdmin();
  const ahora = Date.now();
  const desde = new Date(ahora - 9 * 86400000).toISOString();

  const { data: compras } = await db
    .from("ai_ledger").select("user_id, created_at").eq("meta->>pack", PACK_PRUEBA.id).gte("created_at", desde).order("created_at", { ascending: true });
  const primera = new Map<string, number>();
  for (const c of compras ?? []) if (!primera.has(c.user_id)) primera.set(c.user_id, new Date(c.created_at).getTime());

  const informe: { user: string; paso: string; accion: string }[] = [];
  for (const [userId, t0] of primera) {
    const { data: previos } = await db.from("upsell_envios").select("paso").eq("user_id", userId);
    const hechos = new Set((previos ?? []).map((p) => p.paso));
    if (hechos.has("baja")) continue;
    const dias = Math.floor((ahora - t0) / 86400000);
    const pendiente = PASOS.find((p) => !hechos.has(p.id) && (p.dias === 0 ? ahora - t0 >= 15 * 60000 : p.dias <= dias));
    if (!pendiente) continue;

    const { data: otras } = await db.from("ai_ledger").select("id", { count: "exact", head: false }).eq("user_id", userId).eq("reason", "stripe").neq("meta->>pack", PACK_PRUEBA.id).limit(1);
    const { data: u } = await db.auth.admin.getUserById(userId);
    const email = u?.user?.email;
    const sub = (u?.user?.app_metadata as { studio_sub?: { status?: string } } | undefined)?.studio_sub;
    const planActivo = !!sub && ["active", "trialing", "past_due"].includes(sub.status || "");
    const ctx = { compro10: (otras ?? []).length > 0 || planActivo, planActivo };
    if (!email) continue;

    if (pendiente.omitir(ctx)) {
      if (real) await db.from("upsell_envios").upsert({ user_id: userId, paso: pendiente.id, estado: "omitido" }, { onConflict: "user_id,paso" });
      informe.push({ user: userId, paso: pendiente.id, accion: "omitido" });
      continue;
    }
    const balance = await getBalance(userId);
    if (!real) { informe.push({ user: userId, paso: pendiente.id, accion: "simulacro" }); continue; }

    const baja = urlBaja(userId);
    const r = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": process.env.BREVO_API_KEY!, "content-type": "application/json" },
      body: JSON.stringify({
        sender: { name: BRAND.name, email: process.env.UPSELL_FROM || "dante@trustmind.online" },
        to: [{ email }],
        subject: asuntoPaso(pendiente, balance),
        htmlContent: pendiente.html({ ...ctx, balance, bajaUrl: baja }),
        headers: { "List-Unsubscribe": `<${baja}>` },
        tags: ["upsell-1-dolar", pendiente.id],
      }),
    });
    if (r.ok) {
      await db.from("upsell_envios").upsert({ user_id: userId, paso: pendiente.id, estado: "enviado" }, { onConflict: "user_id,paso" });
      informe.push({ user: userId, paso: pendiente.id, accion: "enviado" });
    } else {
      console.error("[upsell] Brevo falló", r.status, (await r.text()).slice(0, 200));
      informe.push({ user: userId, paso: pendiente.id, accion: `error ${r.status}` });
    }
  }
  return Response.json({ real, usuarios: primera.size, informe });
}
