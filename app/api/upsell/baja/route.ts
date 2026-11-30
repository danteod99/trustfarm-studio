import { supabaseAdmin } from "@/app/lib/supabase/admin";
import { firmaBaja } from "@/app/lib/upsell";

// Enlace de "No quiero más correos" de la secuencia de upsell.
export async function GET(req: Request) {
  const url = new URL(req.url);
  const u = url.searchParams.get("u") || "";
  const t = url.searchParams.get("t") || "";
  const ok = /^[0-9a-f-]{36}$/i.test(u) && !!process.env.CRON_SECRET && t === firmaBaja(u);
  if (ok) await supabaseAdmin().from("upsell_envios").upsert({ user_id: u, paso: "baja", estado: "baja" }, { onConflict: "user_id,paso" });
  const msg = ok ? "Listo: no te enviaremos más correos de ofertas." : "Enlace no válido.";
  return new Response(`<!doctype html><meta charset="utf-8"><body style="font-family:sans-serif;text-align:center;padding:64px"><h2>${msg}</h2>`, {
    status: ok ? 200 : 400,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}
