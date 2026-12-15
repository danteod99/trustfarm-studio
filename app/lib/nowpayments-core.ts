// NOWPayments (pagos con cripto): reglas puras, sin red ni base. Tests: tests/nowpayments.test.ts.
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export type TipoOrdenCripto = "creditos" | "pro30";
export type EstadoOrdenCripto = "creada" | "pendiente" | "entregando" | "entregada" | "fallida" | "revisar";

/** Estados desde los que un IPN "finished" puede reclamar la entrega (update condicional). */
export const ESTADOS_ENTREGABLES: EstadoOrdenCripto[] = ["creada", "pendiente", "fallida"];

/** Copia del valor con las claves de todos los objetos ordenadas (recursivo; los arrays conservan su orden). */
export function ordenarClaves(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(ordenarClaves);
  if (v && typeof v === "object") {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(v as Record<string, unknown>).sort()) out[k] = ordenarClaves((v as Record<string, unknown>)[k]);
    return out;
  }
  return v;
}

/** Firma que NOWPayments manda en x-nowpayments-sig: HMAC-SHA512 (hex) del JSON con las claves ordenadas. */
export function firmaIpn(cuerpo: unknown, secreto: string): string {
  return createHmac("sha512", secreto).update(JSON.stringify(ordenarClaves(cuerpo))).digest("hex");
}

/** ¿La firma del IPN es válida? Compara en tiempo constante. Falla cerrado ante cualquier dato raro. */
export function firmaIpnValida(cuerpo: unknown, firma: string | null | undefined, secreto: string | undefined): boolean {
  if (!secreto || !firma || typeof firma !== "string") return false;
  if (!cuerpo || typeof cuerpo !== "object" || Array.isArray(cuerpo)) return false;
  const esperada = Buffer.from(firmaIpn(cuerpo, secreto), "utf8");
  const recibida = Buffer.from(firma.trim().toLowerCase(), "utf8");
  if (recibida.length !== esperada.length) return false;
  return timingSafeEqual(esperada, recibida);
}

/** price_amount del IPN (número o texto) = monto guardado en la orden (al centavo). */
export function montoCoincide(priceAmount: unknown, montoOrdenUsd: number): boolean {
  const n = typeof priceAmount === "number" ? priceAmount : typeof priceAmount === "string" ? Number(priceAmount) : NaN;
  if (!Number.isFinite(n) || !Number.isFinite(montoOrdenUsd)) return false;
  return Math.round(n * 100) === Math.round(montoOrdenUsd * 100);
}

/** Estado de la orden según el payment_status del IPN (sin "finished": ese lo maneja la entrega). */
export function estadoPorPago(paymentStatus: string): EstadoOrdenCripto | null {
  switch (paymentStatus) {
    case "waiting":
    case "confirming":
    case "confirmed":
    case "sending":
    case "partially_paid":
      return "pendiente";
    case "failed":
    case "expired":
    case "refunded":
      return "fallida";
    default:
      return null;
  }
}

/** order_id único y sin datos personales: tf-<tipo>-<timestamp>-<aleatorio>. */
export function nuevoOrderId(tipo: TipoOrdenCripto, ahora = Date.now()): string {
  return `tf-${tipo}-${ahora.toString(36)}-${randomBytes(6).toString("hex")}`;
}

/** Referencia del ledger (ai_credit ignora un ref repetido). */
export const refCripto = (orderId: string) => `nowpayments:${orderId}`;
