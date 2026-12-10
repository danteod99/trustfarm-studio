import { getUser, UNAUTHORIZED } from "@/app/lib/auth";
import { getPack, OFERTA_PRUEBA_ACTIVA } from "@/app/lib/catalog";
import { BRAND, SITE_URL } from "@/app/lib/brand";
import { clienteStripe } from "@/app/lib/cliente-stripe";
import { stripe } from "@/app/lib/stripe";
import { yaUsoPrueba } from "@/app/lib/pack-prueba";
import { navegadorAMetadata } from "@/app/lib/pixel-server";

// Crea una sesión de Stripe Checkout para un paquete de créditos (pago único).
export async function POST(req: Request) {
  const user = await getUser();
  if (!user) return UNAUTHORIZED();

  const { pack: packId } = await req.json().catch(() => ({}));
  const pack = getPack(String(packId || ""));
  if (!pack) return Response.json({ error: "Paquete no válido." }, { status: 400 });

  if (pack.id === "prueba" && !OFERTA_PRUEBA_ACTIVA) {
    return Response.json({ error: "La oferta de $1 ya no está disponible. Mira el plan mensual de $20." }, { status: 410 });
  }
  if (pack.id === "prueba" && (await yaUsoPrueba(user.id))) {
    return Response.json({ error: "La oferta de $1 es de una sola compra por cuenta. Elige un paquete." }, { status: 409 });
  }

  try {
    const session = await stripe().checkout.sessions.create({
      mode: "payment",
      // Con cliente propio Stripe muestra las tarjetas guardadas y ofrece guardar la nueva.
      customer: await clienteStripe(user),
      saved_payment_method_options: { payment_method_save: "enabled" },
      client_reference_id: user.id,
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: "usd",
            unit_amount: Math.round(pack.priceUsd * 100),
            product_data: {
              name: `${pack.credits} créditos de generación IA — ${BRAND.name}`,
              description: "Créditos prepagados para generar imágenes y videos con IA.",
            },
          },
        },
      ],
      // Datos del navegador para el Purchase del pixel que manda el webhook.
      metadata: { user_id: user.id, pack_id: pack.id, ...navegadorAMetadata(req) },
      payment_intent_data: { metadata: { user_id: user.id, pack_id: pack.id } },
      success_url: `${SITE_URL}/creditos?pago=ok`,
      cancel_url: `${SITE_URL}/creditos?pago=cancelado`,
    });
    return Response.json({ url: session.url });
  } catch (e) {
    console.error("[checkout]", e);
    return Response.json({ error: "No se pudo iniciar el pago. Intenta de nuevo." }, { status: 500 });
  }
}
