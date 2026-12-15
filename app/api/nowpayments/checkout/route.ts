import { getUser, UNAUTHORIZED } from "@/app/lib/auth";
import { BRAND } from "@/app/lib/brand";
import { CRIPTO_MIN_USD, PACKS, PRO_CRIPTO, PLAN } from "@/app/lib/catalog";
import { proActivo, readPro } from "@/app/lib/pro-core";
import { navegadorAMetadata } from "@/app/lib/pixel-server";
import { supabaseAdmin } from "@/app/lib/supabase/admin";
import { nuevoOrderId, type TipoOrdenCripto } from "@/app/lib/nowpayments-core";
import { SIN_CRIPTO, TABLA_CRIPTO, criptoActivo, crearInvoice } from "@/app/lib/nowpayments";

export const dynamic = "force-dynamic";

// Pago con cripto (NOWPayments Invoice): paquete de créditos o Pro 30 días (pago único).
// body: { tipo: "creditos", pack: "<id>" } | { tipo: "pro30" }. Monto y créditos salen SOLO del catálogo del
// servidor y quedan guardados en la orden; el webhook IPN entrega exactamente eso.
export async function POST(req: Request) {
  if (!criptoActivo()) return Response.json({ error: SIN_CRIPTO }, { status: 503 });
  const user = await getUser();
  if (!user) return UNAUTHORIZED();

  const b = (await req.json().catch(() => ({}))) as { tipo?: unknown; pack?: unknown };
  let tipo: TipoOrdenCripto;
  let packId: string | null = null;
  let creditos = 0;
  let montoUsd: number;
  let descripcion: string;

  if (b.tipo === "pro30") {
    const pro = readPro(user.app_metadata);
    if (proActivo(pro) && pro!.hasta === null) {
      return Response.json({ error: "Ya tienes TrustFarm Studio Pro sin vencimiento." }, { status: 409 });
    }
    tipo = "pro30";
    creditos = PLAN.credits;
    montoUsd = PRO_CRIPTO.priceUsd;
    descripcion = `${PRO_CRIPTO.name} — ${BRAND.name}`;
  } else if (b.tipo === "creditos") {
    // Solo paquetes públicos (la oferta de $1 no va por cripto).
    const pack = PACKS.find((p) => p.id === String(b.pack || ""));
    if (!pack) return Response.json({ error: "Paquete no válido." }, { status: 400 });
    if (pack.priceUsd < CRIPTO_MIN_USD) {
      return Response.json({ error: `El pago con cripto es desde US$${CRIPTO_MIN_USD}.` }, { status: 400 });
    }
    tipo = "creditos";
    packId = pack.id;
    creditos = pack.credits;
    montoUsd = pack.priceUsd;
    descripcion = `${pack.credits} créditos de generación IA — ${BRAND.name}`;
  } else {
    return Response.json({ error: "Tipo de compra no válido." }, { status: 400 });
  }

  const orderId = nuevoOrderId(tipo);
  const db = supabaseAdmin();
  const { error: insErr } = await db.from(TABLA_CRIPTO).insert({
    user_id: user.id,
    order_id: orderId,
    tipo,
    pack_id: packId,
    creditos,
    monto_usd: montoUsd,
    estado: "creada",
    // Datos del navegador para el Purchase del pixel que manda el webhook.
    meta: { email: user.email ?? null, ...(tipo === "pro30" ? { meses: PRO_CRIPTO.meses } : {}), ...navegadorAMetadata(req) },
  });
  if (insErr) {
    console.error("[nowpayments] crear orden:", insErr.message);
    const faltaTabla = insErr.code === "42P01" || /does not exist|schema cache/i.test(insErr.message);
    return Response.json({ error: faltaTabla ? SIN_CRIPTO : "No se pudo iniciar el pago. Intenta de nuevo." }, { status: faltaTabla ? 503 : 500 });
  }

  try {
    const inv = await crearInvoice({ orderId, montoUsd, descripcion });
    await db.from(TABLA_CRIPTO).update({ invoice_id: inv.id, updated_at: new Date().toISOString() }).eq("order_id", orderId);
    return Response.json({ url: inv.url });
  } catch (e) {
    console.error("[nowpayments] invoice:", e instanceof Error ? e.message : e);
    await db.from(TABLA_CRIPTO).update({ estado: "fallida", updated_at: new Date().toISOString() }).eq("order_id", orderId).eq("estado", "creada");
    return Response.json({ error: "No se pudo iniciar el pago con cripto. Intenta de nuevo." }, { status: 502 });
  }
}
