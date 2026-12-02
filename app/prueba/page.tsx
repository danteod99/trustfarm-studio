import Link from "next/link";
import Image from "next/image";
import type { Metadata } from "next";
import { Check, Clapperboard, Coins, CreditCard, ImageIcon, Scissors, UserPlus } from "lucide-react";
import { PACK_PRUEBA, creditCost, getModel } from "@/app/lib/catalog";
import { EDITAR_PRECIOS } from "@/app/lib/editar";
import { EventoAlVer } from "@/app/components/PixelStudio";

// Landing pública de la oferta de entrada de los anuncios (campaña "Studio $1", CP5): explica el $1 ANTES
// de pedir la cuenta. El botón abre el registro y, al terminar, lleva a /creditos?oferta=1 (pago de $1).
// Cifras sacadas del catálogo (no escritas a mano): PACK_PRUEBA, EDITAR_PRECIOS.clips, Foto Flash, Cine Lite.
// Políticas de Meta: sin promesas de dinero, sin cuentas ni volumen masivo, sin logos de terceros.

const C = PACK_PRUEBA.credits;
const FOTO = getModel("z-image")!;
const CINE = getModel("veo-lite")!;
const COSTO_FOTO = creditCost(FOTO, { aspect: "9:16" });
const SEG_CINE = 6;
const COSTO_CINE = creditCost(CINE, { aspect: "9:16", duration: SEG_CINE, resolution: "720p" });
const VIDEOS_CLIPS = Math.floor(C / EDITAR_PRECIOS.clips);
const FOTOS = Math.floor(C / COSTO_FOTO);

const DESTINO = `/entrar?modo=registro&next=${encodeURIComponent("/creditos?oferta=1")}`;

const TITULO = `Prueba TrustFarm Studio: ${C} créditos por $${PACK_PRUEBA.priceUsd}`;
const DESCRIPCION = `Convierte tus videos largos en clips con subtítulos o crea escenas con IA. ${C} créditos por $${PACK_PRUEBA.priceUsd}, una sola vez por cuenta. Los créditos no vencen.`;

export const metadata: Metadata = {
  title: TITULO,
  description: DESCRIPCION,
  alternates: { canonical: "/prueba" },
  openGraph: { title: TITULO, description: DESCRIPCION, url: "/prueba", images: ["/showcase/idea-fruti-portada.jpg"] },
};

const USOS = [
  {
    icon: Scissors,
    titulo: `${VIDEOS_CLIPS} videos largos → clips`,
    texto: "Subes un gameplay, un stream o una clase y la IA detecta los mejores momentos y los corta en clips verticales con subtítulos.",
    costo: `${EDITAR_PRECIOS.clips} créditos por video`,
  },
  {
    icon: ImageIcon,
    titulo: `${FOTOS} imágenes con IA`,
    texto: `Fotos realistas en segundos con ${FOTO.name}: personajes, escenas y portadas.`,
    costo: `${COSTO_FOTO} crédito por imagen`,
  },
  {
    icon: Clapperboard,
    titulo: `1 escena de video de ${SEG_CINE} s con audio`,
    texto: `Con ${CINE.name}: ideal para tu primera frutinovela o un gancho para tus videos.`,
    costo: `${COSTO_CINE} créditos`,
  },
];

const PASOS = [
  { icon: UserPlus, titulo: "Crea tu cuenta", texto: "Con Google o con tu email, en menos de un minuto." },
  { icon: CreditCard, titulo: `Pagas $${PACK_PRUEBA.priceUsd}`, texto: "Pago seguro con tarjeta. Los créditos llegan en segundos." },
  { icon: Coins, titulo: "Creas", texto: "Usa tus créditos cuando quieras: no vencen." },
];

const FAQ = [
  { q: "¿Qué recibo por $1?", a: `${C} créditos en tu cuenta de TrustFarm Studio para usarlos en clips, imágenes o videos con IA.` },
  { q: "¿Los créditos vencen?", a: "No. Quedan en tu cuenta hasta que los uses." },
  { q: "¿Puedo comprar la oferta varias veces?", a: "No: es una sola vez por cuenta y por tarjeta. Después puedes seguir con un paquete o el plan mensual." },
  { q: "¿Se renueva o me cobran algo después?", a: "No. Es un pago único de $1, sin suscripción." },
  { q: "¿Y si una generación falla?", a: "Si la IA no entrega el resultado, los créditos vuelven a tu saldo automáticamente." },
];

function Cta({ className = "" }: { className?: string }) {
  return (
    <Link href={DESTINO} className={`btn-primary !px-6 !py-3 ${className}`}>
      Crear cuenta y probar por ${PACK_PRUEBA.priceUsd}
    </Link>
  );
}

export default function PruebaPage() {
  return (
    <div className="overflow-x-clip">
      <EventoAlVer evento="ViewContent" datos={{ content_name: "oferta-1", value: PACK_PRUEBA.priceUsd, currency: "USD" }} />

      <section className="mx-auto grid max-w-6xl items-center gap-10 px-4 pb-8 pt-12 lg:grid-cols-2 lg:pt-20">
        <div>
          <p className="eyebrow">Oferta de bienvenida · una por cuenta</p>
          <h1 className="mt-3 text-4xl font-bold tracking-tight sm:text-5xl">
            {C} créditos por <span className="text-brand-2">${PACK_PRUEBA.priceUsd}</span>
          </h1>
          <p className="mt-4 text-lg text-mute">
            Prueba TrustFarm Studio con tu propio video: conviértelo en clips listos para Reels y Shorts, o crea tus primeras
            escenas con IA.
          </p>
          <ul className="mt-6 space-y-2 text-sm">
            {["Tus créditos no vencen", "Pago único, sin suscripción", "Sin editar nada a mano"].map((t) => (
              <li key={t} className="flex items-center gap-2">
                <Check size={16} className="text-brand-2" /> {t}
              </li>
            ))}
          </ul>
          <div className="mt-8">
            <Cta />
          </div>
          <p className="mt-3 text-sm text-mute">¿Ya tienes cuenta? <Link href={`/entrar?next=${encodeURIComponent("/creditos?oferta=1")}`} className="text-brand-2">Entra aquí</Link></p>
        </div>
        <Image
          src="/showcase/idea-fruti-portada.jpg"
          alt="Escena de frutinovela creada con IA en TrustFarm Studio"
          width={514}
          height={900}
          priority
          className="mx-auto h-auto max-h-[560px] w-auto rounded-xl"
        />
      </section>

      <section className="mx-auto max-w-6xl px-4 py-12">
        <h2 className="text-3xl font-bold tracking-tight">Qué puedes hacer con {C} créditos</h2>
        <p className="mt-2 text-mute">Elige una de estas opciones (o combínalas):</p>
        <div className="mt-6 grid gap-4 md:grid-cols-3">
          {USOS.map(({ icon: Icon, titulo, texto, costo }) => (
            <div key={titulo} className="rounded-xl border border-line bg-panel p-5">
              <Icon size={22} className="text-brand-2" />
              <h3 className="mt-3 font-semibold">{titulo}</h3>
              <p className="mt-2 text-sm text-mute">{texto}</p>
              <p className="mt-3 text-xs uppercase tracking-wider text-mute">{costo}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-12">
        <h2 className="text-3xl font-bold tracking-tight">Cómo funciona</h2>
        <div className="mt-6 grid gap-4 md:grid-cols-3">
          {PASOS.map(({ icon: Icon, titulo, texto }, i) => (
            <div key={titulo} className="rounded-xl border border-line bg-panel p-5">
              <p className="text-xs font-semibold uppercase tracking-wider text-brand-2">Paso {i + 1}</p>
              <Icon size={22} className="mt-3" />
              <h3 className="mt-3 font-semibold">{titulo}</h3>
              <p className="mt-2 text-sm text-mute">{texto}</p>
            </div>
          ))}
        </div>
        <div className="mt-8">
          <Cta />
        </div>
      </section>

      <section className="mx-auto max-w-3xl px-4 py-12">
        <h2 className="text-3xl font-bold tracking-tight">Preguntas frecuentes</h2>
        <div className="mt-6 space-y-3">
          {FAQ.map((f) => (
            <details key={f.q} className="rounded-xl border border-line bg-panel p-4">
              <summary className="cursor-pointer font-semibold">{f.q}</summary>
              <p className="mt-2 text-sm text-mute">{f.a}</p>
            </details>
          ))}
        </div>
        <div className="mt-10 text-center">
          <Cta />
          <p className="mt-3 text-xs text-mute">Una sola vez por cuenta y por tarjeta.</p>
        </div>
      </section>
    </div>
  );
}
