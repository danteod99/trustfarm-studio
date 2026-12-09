// TrustFarm Studio Pro: plan que se cotiza por WhatsApp y el admin activa a mano (sin Stripe, sin precio publicado).
// Incluye lo del Plan mensual (créditos cada mes) + «Revisar y enviar» (Editar) con editores invitados.
// Estado en auth.users.app_metadata.studio_pro (solo lo escribe el servidor). Reglas puras: tests/pro.test.ts.

import { PLAN } from "./catalog.ts";

export interface StudioPro {
  /** Inicio del Pro actual (ISO). Los meses de créditos se cuentan desde aquí. */
  desde: string;
  /** Fin (ISO) o null = sin vencimiento. */
  hasta: string | null;
  /** Admin que lo activó o cambió. */
  por: string;
  /** Último período (0 = primer mes) cuyos créditos ya se acreditaron. -1 = ninguno. */
  acreditado: number;
}

/** Créditos por mes de Pro: los mismos del Plan mensual. */
export const PRO_CREDITOS = PLAN.credits;
/** Duraciones que ofrece el admin (meses); null = sin vencimiento. */
export const PRO_MESES = [1, 3, 6, 12, null] as const;
/** Como mucho se ponen al día estos meses de golpe (si alguien no entró en mucho tiempo). */
export const MAX_MESES_ATRASADOS = 12;

export const PRO_WHATSAPP_TEXTO = "Hola, quiero activar TrustFarm Studio Pro (revisar y enviar videos a la granja con mi equipo).";

export function readPro(appMetadata: unknown): StudioPro | null {
  const p = (appMetadata as { studio_pro?: Partial<StudioPro> } | null)?.studio_pro;
  if (!p || typeof p.desde !== "string") return null;
  return {
    desde: p.desde,
    hasta: typeof p.hasta === "string" ? p.hasta : null,
    por: typeof p.por === "string" ? p.por : "",
    acreditado: Number.isInteger(p.acreditado) ? (p.acreditado as number) : -1,
  };
}

export function proActivo(pro: StudioPro | null, now = new Date()): boolean {
  if (!pro) return false;
  if (new Date(pro.desde).getTime() > now.getTime()) return false;
  return pro.hasta === null || new Date(pro.hasta).getTime() > now.getTime();
}

/** Suma meses de calendario (31-ene + 1 mes = 28/29-feb, no 3-mar). */
export function sumarMeses(fecha: Date, meses: number): Date {
  const d = new Date(fecha.getTime());
  const dia = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + meses);
  const ultimo = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(dia, ultimo));
  return d;
}

/** Período (mes) en curso desde `desde`: 0 el primer mes, 1 el segundo… */
export function periodoActual(desde: string, now = new Date()): number {
  const ini = new Date(desde);
  if (now.getTime() < ini.getTime()) return -1;
  let n = (now.getUTCFullYear() - ini.getUTCFullYear()) * 12 + (now.getUTCMonth() - ini.getUTCMonth());
  while (n > 0 && sumarMeses(ini, n).getTime() > now.getTime()) n--;
  return Math.max(0, n);
}

/** Períodos que faltan acreditar (en orden), como mucho MAX_MESES_ATRASADOS. Vacío si no está activo. */
export function periodosPendientes(pro: StudioPro | null, now = new Date()): number[] {
  if (!proActivo(pro, now)) return [];
  const actual = periodoActual(pro!.desde, now);
  const desde = Math.max(pro!.acreditado + 1, actual - MAX_MESES_ATRASADOS + 1);
  const out: number[] = [];
  for (let i = desde; i <= actual; i++) out.push(i);
  return out;
}

/** Referencia única del ledger por usuario, inicio de Pro y mes: acreditar dos veces no suma dos veces. */
export const refCreditosPro = (userId: string, desde: string, periodo: number) => `pro:${userId}:${desde.slice(0, 10)}:${periodo}`;

/**
 * Nuevo estado al activar/extender. Si ya estaba activo se respeta su inicio (y los créditos acreditados) y
 * se alarga desde el fin actual; si no, empieza hoy. `meses` null = sin vencimiento.
 */
export function activarPro(prev: StudioPro | null, meses: number | null, admin: string, now = new Date()): StudioPro {
  const sigue = proActivo(prev, now);
  const desde = sigue ? prev!.desde : now.toISOString();
  const base = sigue && prev!.hasta ? new Date(prev!.hasta) : now;
  return {
    desde,
    hasta: meses === null ? null : sumarMeses(base, meses).toISOString(),
    por: admin,
    acreditado: sigue ? prev!.acreditado : -1,
  };
}

/** Quitar Pro: vence ahora (se conserva el historial). */
export function quitarPro(prev: StudioPro, admin: string, now = new Date()): StudioPro {
  return { ...prev, hasta: now.toISOString(), por: admin };
}
