import { SITE_URL } from "@/app/lib/brand";
import { supabaseAdmin } from "@/app/lib/supabase/admin";
import type { EstadoOrdenCripto, TipoOrdenCripto } from "@/app/lib/nowpayments-core";

// NOWPayments en el servidor: config, crear la factura (invoice) y leer/guardar órdenes (tabla ai_cripto_ordenes,
// supabase/23_cripto_nowpayments.sql). Claves SOLO por entorno: NOWPAYMENTS_API_KEY y NOWPAYMENTS_IPN_SECRET.

const API = "https://api.nowpayments.io/v1";
export const TABLA_CRIPTO = "ai_cripto_ordenes";
export const SIN_CRIPTO = "El pago con cripto todavía no está disponible. Paga con tarjeta o escríbenos a soporte.";

/** Sin las dos claves no se ofrece el botón ni se crean facturas (sin el secreto IPN no se podría entregar). */
export function criptoActivo(): boolean {
  return !!process.env.NOWPAYMENTS_API_KEY && !!process.env.NOWPAYMENTS_IPN_SECRET;
}

export interface OrdenCripto {
  id: string;
  user_id: string;
  order_id: string;
  tipo: TipoOrdenCripto;
  pack_id: string | null;
  creditos: number;
  monto_usd: number;
  estado: EstadoOrdenCripto;
  invoice_id: string | null;
  payment_id: string | null;
  payment_status: string | null;
  meta: Record<string, unknown>;
}

const parseOrden = (r: Record<string, unknown>): OrdenCripto => ({ ...(r as unknown as OrdenCripto), monto_usd: Number(r.monto_usd), creditos: Number(r.creditos) || 0 });

export async function leerOrden(orderId: string): Promise<OrdenCripto | null> {
  const { data, error } = await supabaseAdmin().from(TABLA_CRIPTO).select("*").eq("order_id", orderId).maybeSingle();
  if (error) throw new Error(`${TABLA_CRIPTO}: ${error.message}`);
  return data ? parseOrden(data) : null;
}

/** Crea la factura en NOWPayments y devuelve { id, invoice_url }. Lanza con un mensaje para el log. */
export async function crearInvoice(o: { orderId: string; montoUsd: number; descripcion: string }): Promise<{ id: string; url: string }> {
  const key = process.env.NOWPAYMENTS_API_KEY;
  if (!key) throw new Error("falta NOWPAYMENTS_API_KEY");
  const r = await fetch(`${API}/invoice`, {
    method: "POST",
    headers: { "x-api-key": key, "Content-Type": "application/json" },
    body: JSON.stringify({
      price_amount: o.montoUsd,
      price_currency: "usd",
      order_id: o.orderId,
      order_description: o.descripcion,
      ipn_callback_url: `${SITE_URL}/api/nowpayments/webhook`,
      success_url: `${SITE_URL}/creditos?cripto=ok`,
      cancel_url: `${SITE_URL}/creditos?cripto=cancelado`,
    }),
    signal: AbortSignal.timeout(20_000),
  });
  const d = (await r.json().catch(() => ({}))) as { id?: string | number; invoice_url?: string; message?: string };
  if (!r.ok || !d.invoice_url) throw new Error(`invoice ${r.status}: ${String(d.message ?? "sin invoice_url").slice(0, 200)}`);
  // Solo se redirige a una página de pago de NOWPayments.
  const u = new URL(d.invoice_url);
  if (u.protocol !== "https:" || !(u.hostname === "nowpayments.io" || u.hostname.endsWith(".nowpayments.io"))) {
    throw new Error(`invoice_url inesperada: ${u.hostname}`);
  }
  return { id: String(d.id ?? ""), url: d.invoice_url };
}
