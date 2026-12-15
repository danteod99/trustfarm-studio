import { FORBIDDEN, getUser, isAdminEmail } from "@/app/lib/auth";
import { supabaseAdmin } from "@/app/lib/supabase/admin";

// Admin: ventas y uso de los últimos 30 días.
export async function GET() {
  const admin = await getUser();
  if (!admin || !isAdminEmail(admin.email)) return FORBIDDEN();

  const since = new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString();
  const db = supabaseAdmin();
  const [{ data: stripeSales }, { data: cripto }, { data: gens }, { data: workers }] = await Promise.all([
    db.from("ai_ledger").select("user_id, delta, meta, created_at").eq("reason", "stripe").gte("created_at", since),
    // Pagos con cripto entregados (paquetes y Pro 30 días). Si aún no existe la tabla (SQL 23) da error y se ignora.
    db.from("ai_cripto_ordenes").select("user_id, monto_usd").eq("estado", "entregada").gte("entregada_at", since),
    db.from("ai_generations").select("model, status, cost_credits, provider_ref").gte("created_at", since),
    db.from("ai_workers").select("id, models, last_seen, info"),
  ]);
  const sales = [
    ...(stripeSales ?? []).map((r: any) => ({ user_id: r.user_id, usd: Number(r.meta?.amount_usd) || 0 })),
    ...(cripto ?? []).map((r: any) => ({ user_id: r.user_id, usd: Number(r.monto_usd) || 0 })),
  ];

  const revenue = sales.reduce((s, r) => s + r.usd, 0);
  const byModel: Record<string, { total: number; failed: number; credits: number; local: number }> = {};
  for (const g of gens ?? []) {
    const m = (byModel[g.model] ??= { total: 0, failed: 0, credits: 0, local: 0 });
    m.total++;
    if ((g as any).provider_ref?.local) m.local++;
    if (g.status === "failed") m.failed++;
    else m.credits += g.cost_credits;
  }
  return Response.json({
    revenueUsd: revenue,
    purchases: sales.length,
    buyers: new Set(sales.map((s) => s.user_id)).size,
    byModel,
    workers: (workers ?? []).map((w: any) => ({
      id: w.id,
      models: w.models,
      lastSeen: w.last_seen,
      online: Date.now() - new Date(w.last_seen).getTime() < 90_000,
      info: w.info,
    })),
  });
}
