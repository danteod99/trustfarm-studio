import { PACKS, PRO_CRIPTO } from "@/app/lib/catalog";
import { addCredits } from "@/app/lib/credits";
import { enviarEventoStudio, navegadorDeMetadata } from "@/app/lib/pixel-server";
import { activarProCripto } from "@/app/lib/pro";
import { SITE_URL } from "@/app/lib/brand";
import { supabaseAdmin } from "@/app/lib/supabase/admin";
import { ESTADOS_ENTREGABLES, estadoPorPago, firmaIpnValida, montoCoincide, refCripto } from "@/app/lib/nowpayments-core";
import { TABLA_CRIPTO, leerOrden } from "@/app/lib/nowpayments";

export const dynamic = "force-dynamic";

// IPN de NOWPayments. Falla cerrado: sin secreto → 503; firma ausente o inválida → 401.
// Entrega SOLO con payment_status "finished", lo guardado en la orden (no lo que diga el IPN), y de forma
// idempotente: un update condicional pasa la orden a "entregando" (solo uno gana) y al final a "entregada".
// Si la entrega falla se devuelve la orden a "pendiente" y se responde 500 para que NOWPayments reintente.
export async function POST(req: Request) {
  const secreto = process.env.NOWPAYMENTS_IPN_SECRET;
  if (!secreto) {
    console.error("[nowpayments] IPN recibido pero falta NOWPAYMENTS_IPN_SECRET");
    return new Response("not configured", { status: 503 });
  }

  let cuerpo: Record<string, unknown>;
  try {
    cuerpo = JSON.parse(await req.text());
  } catch {
    return new Response("bad json", { status: 400 });
  }
  if (!firmaIpnValida(cuerpo, req.headers.get("x-nowpayments-sig"), secreto)) {
    console.error("[nowpayments] firma IPN inválida");
    return new Response("bad signature", { status: 401 });
  }

  const orderId = typeof cuerpo.order_id === "string" ? cuerpo.order_id : "";
  const status = typeof cuerpo.payment_status === "string" ? cuerpo.payment_status : "";
  const paymentId = cuerpo.payment_id != null ? String(cuerpo.payment_id) : null;
  if (!orderId || !status) return Response.json({ received: true, ignored: true });

  const db = supabaseAdmin();
  let orden;
  try {
    orden = await leerOrden(orderId);
  } catch (e) {
    console.error("[nowpayments] leer orden:", (e as Error).message);
    return new Response("db error", { status: 500 });
  }
  if (!orden) {
    console.error("[nowpayments] IPN de una orden que no existe:", orderId);
    return Response.json({ received: true, ignored: true });
  }
  if (orden.estado === "entregada" || orden.estado === "entregando") return Response.json({ received: true, duplicate: true });

  const ahora = () => new Date().toISOString();
  const seguimiento = {
    payment_status: status,
    ...(paymentId ? { payment_id: paymentId } : {}),
    meta: { ...orden.meta, pay_currency: cuerpo.pay_currency ?? null, actually_paid: cuerpo.actually_paid ?? null },
    updated_at: ahora(),
  };

  if (status !== "finished") {
    const estado = estadoPorPago(status);
    await db.from(TABLA_CRIPTO)
      .update({ ...seguimiento, ...(estado && orden.estado !== "revisar" ? { estado } : {}) })
      .eq("order_id", orderId)
      .in("estado", ESTADOS_ENTREGABLES);
    return Response.json({ received: true, status });
  }

  // finished: el monto facturado debe ser el de la orden (en USD).
  const moneda = String(cuerpo.price_currency ?? "").toLowerCase();
  if (moneda !== "usd" || !montoCoincide(cuerpo.price_amount, orden.monto_usd)) {
    console.error(`[nowpayments] monto inesperado en ${orderId}: ${String(cuerpo.price_amount)} ${moneda} (orden ${orden.monto_usd} usd)`);
    await db.from(TABLA_CRIPTO).update({ ...seguimiento, estado: "revisar" }).eq("order_id", orderId).in("estado", ESTADOS_ENTREGABLES);
    return Response.json({ received: true, review: true });
  }

  // Reclamo atómico: solo un IPN pasa de creada/pendiente/fallida a "entregando".
  const { data: reclamada, error: claimErr } = await db.from(TABLA_CRIPTO)
    .update({ ...seguimiento, estado: "entregando" })
    .eq("order_id", orderId)
    .in("estado", ESTADOS_ENTREGABLES)
    .select("order_id");
  if (claimErr) {
    console.error("[nowpayments] reclamar orden:", claimErr.message);
    return new Response("db error", { status: 500 });
  }
  if (!reclamada?.length) return Response.json({ received: true, duplicate: true });

  let contenido: string;
  try {
    if (orden.tipo === "creditos") {
      const pack = PACKS.find((p) => p.id === orden.pack_id);
      if (!(orden.creditos > 0)) throw new Error(`orden ${orderId} sin créditos`);
      await addCredits(orden.user_id, orden.creditos, "cripto", refCripto(orderId), {
        pack: orden.pack_id,
        amount_usd: orden.monto_usd,
        order_id: orderId,
        payment_id: paymentId,
        pay_currency: cuerpo.pay_currency ?? null,
      });
      contenido = `Paquete ${pack?.name ?? orden.pack_id} (cripto)`;
    } else {
      const meses = Number(orden.meta?.meses) || PRO_CRIPTO.meses;
      await activarProCripto(orden.user_id, meses, orderId, refCripto(orderId));
      contenido = `${PRO_CRIPTO.name} (cripto)`;
    }
  } catch (e) {
    console.error(`[nowpayments] no se pudo entregar ${orderId}:`, (e as Error).message);
    await db.from(TABLA_CRIPTO).update({ estado: "pendiente", updated_at: ahora() }).eq("order_id", orderId).eq("estado", "entregando");
    return new Response("deliver failed", { status: 500 }); // NOWPayments reintenta
  }

  // Ya se entregó: aunque este update falle NO se vuelve a "pendiente" (evita entregar dos veces).
  const { error: finErr } = await db.from(TABLA_CRIPTO)
    .update({ estado: "entregada", entregada_at: ahora(), updated_at: ahora() })
    .eq("order_id", orderId)
    .eq("estado", "entregando");
  if (finErr) console.error(`[nowpayments] ${orderId} entregada pero no se pudo marcar:`, finErr.message);

  // Pixel: compra real con monto (event_id = orden, así un reintento no duplica).
  const md = orden.meta as Record<string, string>;
  await enviarEventoStudio({
    evento: "Purchase",
    eventId: refCripto(orderId),
    url: `${SITE_URL}/creditos`,
    customData: { value: orden.monto_usd, currency: "USD", content_name: contenido },
    email: typeof md?.email === "string" ? md.email : null,
    externalId: orden.user_id,
    ...navegadorDeMetadata(md),
  });

  return Response.json({ received: true, delivered: true });
}
