import { createHmac } from "node:crypto";
import { BRAND, SITE_URL } from "@/app/lib/brand";

// Secuencia de 4 correos tras la oferta de $1 (día 0, 1, 3 y 7 desde la compra).
// Los pasos d3 y d7 se omiten si el cliente ya compró algo más (d3) o ya tiene el plan (d7).

export type PasoId = "d0" | "d1" | "d3" | "d7";
export interface CtxCorreo { balance: number; compro10: boolean; planActivo: boolean; bajaUrl: string }
export interface Paso { id: PasoId; dias: number; asunto: string; omitir: (c: Pick<CtxCorreo, "compro10" | "planActivo">) => boolean; html: (c: CtxCorreo) => string }

const boton = (href: string, texto: string) =>
  `<p style="margin:28px 0"><a href="${href}" style="background:#22d3ee;color:#07090d;font-weight:700;text-decoration:none;padding:14px 28px;border-radius:999px;display:inline-block">${texto}</a></p>`;

function plantilla(c: CtxCorreo, cuerpo: string) {
  return `<!doctype html><html><body style="margin:0;background:#f3f5f9;font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:#0e121a">
<div style="max-width:560px;margin:0 auto;padding:28px 20px">
<p style="font-weight:800;letter-spacing:.12em;font-size:13px;color:#3b82f6;margin:0 0 18px">${BRAND.name.toUpperCase()}</p>
<div style="background:#fff;border-radius:16px;padding:28px;line-height:1.55;font-size:16px">${cuerpo}</div>
<p style="font-size:12px;color:#6b7280;margin:18px 4px">Recibes este correo porque compraste la oferta de $1 en ${BRAND.domain}. <a href="${c.bajaUrl}" style="color:#6b7280">No quiero más correos</a>.</p>
</div></body></html>`;
}

export const PASOS: Paso[] = [
  {
    id: "d0", dias: 0, asunto: "Tu primer resultado y cómo mejorarlo",
    omitir: () => false,
    html: (c) => plantilla(c, `<h2 style="margin-top:0">¡Ya tienes tus primeros créditos! 🎉</h2>
<p>Para sacarles el jugo, empieza por algo simple:</p>
<ul><li><b>Imágenes:</b> elige una plantilla (frutinovelas, escenas, personajes), cambia el texto entre [corchetes] y genera.</li>
<li><b>Video largo:</b> pega tu video en <i>Multiclipping</i> y la IA lo corta en clips para TikTok, Reels y Shorts.</li></ul>
<p>Te quedan <b>${c.balance} créditos</b>.</p>${boton(`${SITE_URL}/estudio`, "Crear mi primer resultado")}`),
  },
  {
    id: "d1", dias: 1, asunto: "3 formas de gastar mejor tus créditos",
    omitir: () => false,
    html: (c) => plantilla(c, `<h2 style="margin-top:0">Tips para que rindan más</h2>
<ol><li><b>Guarda tu personaje.</b> Así tus escenas se ven siempre iguales, como una serie.</li>
<li><b>Prueba con imágenes antes de animar.</b> Una imagen cuesta desde 10 créditos; así eliges la mejor antes de pasar a video.</li>
<li><b>Corta un video largo.</b> Uno solo puede darte varios clips para publicar toda la semana.</li></ol>
<p>Saldo actual: <b>${c.balance} créditos</b>.</p>${boton(`${SITE_URL}/ideas`, "Ver ideas para empezar")}`),
  },
  {
    id: "d3", dias: 3, asunto: `Te quedan ${"{saldo}"} créditos: recarga con bonus`,
    omitir: (c) => c.compro10,
    html: (c) => plantilla(c, `<h2 style="margin-top:0">¿Seguimos creando?</h2>
<p>Tu saldo es de <b>${c.balance} créditos</b>. Si quieres seguir sin parar, el paquete <b>Inicial</b> son <b>1000 créditos por $10</b>: 10 veces lo que probaste.</p>
<p>Los créditos <b>no vencen</b>, así que los usas cuando quieras.</p>${boton(`${SITE_URL}/creditos#paquetes`, "Recargar $10 · 1000 créditos")}`),
  },
  {
    id: "d7", dias: 7, asunto: "Más créditos por menos: el plan de $20 al mes",
    omitir: (c) => c.planActivo,
    html: (c) => plantilla(c, `<h2 style="margin-top:0">Si vas a crear seguido, esto te conviene</h2>
<p>Con el <b>plan mensual de $20</b> recibes <b>2600 créditos</b> (+30 % más que comprando sueltos). Se acumulan y <b>no vencen</b>. Puedes cancelarlo cuando quieras.</p>
<p style="color:#6b7280">Saldo actual: ${c.balance} créditos.</p>${boton(`${SITE_URL}/creditos`, "Ver el plan mensual")}`),
  },
];

/** Firma para el enlace de baja (sin sesión): HMAC del usuario con CRON_SECRET. */
export function firmaBaja(userId: string): string {
  return createHmac("sha256", process.env.CRON_SECRET || "").update(`baja:${userId}`).digest("hex").slice(0, 32);
}
export const urlBaja = (userId: string) => `${SITE_URL}/api/upsell/baja?u=${userId}&t=${firmaBaja(userId)}`;

export const asuntoPaso = (p: Paso, balance: number) => p.asunto.replace("{saldo}", String(balance));
