import type { User } from "@supabase/supabase-js";
import { isAdminEmail } from "@/app/lib/auth";
import { addCredits } from "@/app/lib/credits";
import { CONTACTO } from "@/app/lib/minipc";
import { supabaseAdmin } from "@/app/lib/supabase/admin";
import {
  PRO_CREDITOS, PRO_WHATSAPP_TEXTO, activarPro, periodosPendientes, proActivo, readPro, refCreditosPro, type StudioPro,
} from "@/app/lib/pro-core";

// TrustFarm Studio Pro en el servidor: leer, guardar y acreditar los créditos mensuales.

/** ¿El usuario es Pro? Los admins siempre lo son (para probar y dar soporte). */
export function esPro(user: Pick<User, "email" | "app_metadata">): boolean {
  return isAdminEmail(user.email) || proActivo(readPro(user.app_metadata));
}

/** ¿El dueño de una granja es Pro? (para sus editores invitados). */
export async function ownerEsPro(ownerId: string): Promise<boolean> {
  const { data } = await supabaseAdmin().auth.admin.getUserById(ownerId);
  return !!data.user && esPro(data.user);
}

export async function guardarPro(userId: string, pro: StudioPro): Promise<void> {
  const db = supabaseAdmin();
  const { data, error } = await db.auth.admin.getUserById(userId);
  if (error || !data.user) throw new Error(`usuario ${userId}: ${error?.message ?? "no existe"}`);
  const { error: upErr } = await db.auth.admin.updateUserById(userId, {
    app_metadata: { ...data.user.app_metadata, studio_pro: pro },
  });
  if (upErr) throw new Error(`guardar Pro: ${upErr.message}`);
}

/**
 * Acredita los meses de Pro que falten (idempotente por referencia). Se llama al activar y en cada carga de
 * página del usuario (Header), así no depende de un cron. Nunca lanza.
 */
export async function acreditarMesesPro(user: Pick<User, "id" | "app_metadata">, now = new Date()): Promise<number> {
  const pro = readPro(user.app_metadata);
  const pendientes = periodosPendientes(pro, now);
  if (!pro || !pendientes.length) return 0;
  let ultimo = pro.acreditado;
  try {
    for (const p of pendientes) {
      await addCredits(user.id, PRO_CREDITOS, "pro", refCreditosPro(user.id, pro.desde, p), { periodo: p, desde: pro.desde });
      ultimo = p;
    }
  } catch (e) {
    console.error("[pro] acreditar créditos:", (e as Error).message);
  }
  if (ultimo !== pro.acreditado) {
    // Se relee el usuario para no pisar cambios hechos en medio (p. ej. el admin extendió el plan).
    try {
      const { data } = await supabaseAdmin().auth.admin.getUserById(user.id);
      const actual = readPro(data.user?.app_metadata);
      if (actual && actual.desde === pro.desde) await guardarPro(user.id, { ...actual, acreditado: Math.max(actual.acreditado, ultimo) });
    } catch (e) {
      console.error("[pro] guardar mes acreditado:", (e as Error).message);
    }
  }
  return ultimo - pro.acreditado;
}

/**
 * Pro pagado con cripto (NOWPayments): suma `meses` con la misma regla que el admin (activarPro): si ya tiene
 * Pro vigente se alarga desde su fecha de fin, si no empieza hoy. No toca la suscripción de Stripe
 * (app_metadata.studio_sub es otro campo). Si ya tiene Pro SIN vencimiento no se acorta: se abonan los
 * créditos del mes pagado (ref única de la orden). Lanza si no pudo guardar (el webhook responde 500 y se reintenta).
 */
export async function activarProCripto(userId: string, meses: number, orderId: string, refCreditos: string): Promise<{ hasta: string | null; soloCreditos: boolean }> {
  const { data, error } = await supabaseAdmin().auth.admin.getUserById(userId);
  if (error || !data.user) throw new Error(`usuario ${userId}: ${error?.message ?? "no existe"}`);
  const prev = readPro(data.user.app_metadata);
  if (proActivo(prev) && prev!.hasta === null) {
    await addCredits(userId, PRO_CREDITOS, "cripto", refCreditos, { tipo: "pro30", order_id: orderId, pro_sin_vencimiento: true });
    return { hasta: null, soloCreditos: true };
  }
  const pro = activarPro(prev, meses, `nowpayments:${orderId}`);
  await guardarPro(userId, pro);
  // Créditos del primer mes ya (si extiende un Pro vigente, el mes nuevo se acredita cuando empiece).
  await acreditarMesesPro({ id: userId, app_metadata: { ...data.user.app_metadata, studio_pro: pro } });
  return { hasta: pro.hasta, soloCreditos: false };
}

export const PRO_WHATSAPP_URL = `${CONTACTO.whatsappUrl}?text=${encodeURIComponent(PRO_WHATSAPP_TEXTO)}`;

export const SIN_PRO = (editor = false) =>
  Response.json(
    {
      error: editor
        ? "La granja que te invitó ya no tiene TrustFarm Studio Pro. Pídele al dueño que lo renueve."
        : "Revisar y enviar a la granja es parte de TrustFarm Studio Pro. Consulta el precio y actívalo por WhatsApp.",
      sinPro: true,
      whatsapp: PRO_WHATSAPP_URL,
    },
    { status: 402 },
  );
