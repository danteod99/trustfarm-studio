import { carpetaDeCuenta } from "@/app/lib/descarga-core";
import { supabaseAdmin } from "@/app/lib/supabase/admin";

// Resuelve, para una lista de entregas (tool_deliveries.id), las carpetas de cuenta ("@usuario")
// a las que pertenece cada video según editor_videos.account_ids + farm_accounts.handle.
// Usado tanto por la descarga automática web (/api/bucles/descarga) como por TrustFarm Desktop
// (/api/desktop/entregas/firmar) para que en la Mini PC cada video caiga en la carpeta de su cuenta.
export async function carpetasPorEntrega(deliveryIds: string[], owner: string): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  if (!deliveryIds.length) return out;

  const db = supabaseAdmin();
  const { data: videos, error: vErr } = await db
    .from("editor_videos")
    .select("delivery_id, account_ids")
    .eq("owner", owner)
    .in("delivery_id", deliveryIds);
  if (vErr || !videos?.length) return out;

  const accIds = [
    ...new Set(
      videos.flatMap((v) => (Array.isArray(v.account_ids) ? v.account_ids : [])).filter((x): x is string => typeof x === "string" && !!x)
    ),
  ];
  if (!accIds.length) return out;

  const { data: cuentas, error: cErr } = await db
    .from("farm_accounts")
    .select("id, handle")
    .eq("user_id", owner)
    .in("id", accIds);
  if (cErr || !cuentas?.length) return out;

  const handlePorId = new Map<string, string>();
  for (const c of cuentas) {
    const carpeta = carpetaDeCuenta(String(c.handle ?? ""));
    if (carpeta) handlePorId.set(String(c.id), carpeta);
  }

  for (const v of videos) {
    const did = typeof v.delivery_id === "string" ? v.delivery_id : "";
    if (!did) continue;
    const ids = Array.isArray(v.account_ids) ? v.account_ids : [];
    const carpetas = [...new Set(ids.map((id) => handlePorId.get(String(id))).filter((x): x is string => !!x))];
    if (carpetas.length) out.set(did, carpetas);
  }
  return out;
}
