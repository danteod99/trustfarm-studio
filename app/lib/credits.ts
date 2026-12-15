import { CREDITOS_POR_USD } from "@/app/lib/catalog";
import { supabaseAdmin } from "@/app/lib/supabase/admin";

// ───────── Unidad de créditos (US$1 = 100 créditos) ─────────
// Los precios del código ya están en la unidad nueva. Hasta que se aplique supabase/18_creditos_x10.sql
// los saldos de la base siguen en la vieja (US$1 = 10): en esa ventana NO se cobra ni se abonan montos
// que salen del código (paquetes, plan, regalos del admin). Se falla "cerrado" con un aviso amable y
// los webhooks de Stripe responden 500 para que Stripe reintente. Los reembolsos que leen el monto de la
// propia base (cost_credits, tool_runs.credits, cobro de clip_jobs) no pasan por aquí: la migración
// convierte la fila y el saldo en la misma transacción, así que siempre cuadran.
export const MANTENIMIENTO_CREDITOS = "Estamos actualizando el sistema de créditos. Intenta de nuevo en unos minutos.";
let unidadLista = false;

/** ¿La base ya está en la unidad nueva? Solo se cachea el "sí" (una consulta por instancia hasta entonces). */
export async function unidadCreditosLista(): Promise<boolean> {
  if (unidadLista) return true;
  const { data, error } = await supabaseAdmin().from("ai_creditos_unidad").select("creditos_por_usd").eq("id", 1).maybeSingle();
  if (!error && Number(data?.creditos_por_usd) === CREDITOS_POR_USD) unidadLista = true;
  else console.error("[credits] la base aún no está en la unidad nueva (falta supabase/18_creditos_x10.sql)");
  return unidadLista;
}

export async function getBalance(userId: string): Promise<number> {
  const { data } = await supabaseAdmin().from("ai_wallets").select("credits").eq("user_id", userId).maybeSingle();
  return data?.credits ?? 0;
}

export type ChargeResult = { ok: true; balance: number } | { ok: false; error: string; insufficient?: boolean };

/** Cobra créditos de forma atómica (falla si no alcanza el saldo). */
export async function chargeCredits(userId: string, amount: number, reason: string, ref?: string): Promise<ChargeResult> {
  if (!(await unidadCreditosLista())) return { ok: false, error: MANTENIMIENTO_CREDITOS };
  const { data, error } = await supabaseAdmin().rpc("ai_charge", {
    p_user: userId,
    p_amount: amount,
    p_reason: reason,
    p_ref: ref ?? null,
  });
  if (error) {
    if (error.message?.includes("insufficient_credits")) {
      const balance = await getBalance(userId);
      return {
        ok: false,
        insufficient: true,
        error: `Créditos insuficientes: esta generación cuesta ${amount} y tienes ${balance}.`,
      };
    }
    console.error(`[credits] cobro "${reason}" falló:`, error.message);
    return { ok: false, error: "No se pudo procesar el cobro. Intenta de nuevo." };
  }
  return { ok: true, balance: Number(data) || 0 };
}

/**
 * Abona créditos. Con el mismo `ref` solo se aplica una vez (webhooks repetidos, reembolsos dobles).
 * Pagos (`stripe`, `cripto`) y regalos (`admin`) traen montos del código o tecleados en la unidad nueva: esperan a la migración.
 */
export async function addCredits(
  userId: string,
  amount: number,
  reason: string,
  ref: string,
  meta: Record<string, unknown> = {}
): Promise<number> {
  if ((reason === "stripe" || reason === "admin" || reason === "cripto") && !(await unidadCreditosLista())) throw new Error(MANTENIMIENTO_CREDITOS);
  const { data, error } = await supabaseAdmin().rpc("ai_credit", {
    p_user: userId,
    p_amount: amount,
    p_reason: reason,
    p_ref: ref,
    p_meta: meta,
  });
  if (error) throw new Error(`ai_credit: ${error.message}`);
  return Number(data) || 0;
}
