import Link from "next/link";
import type { Metadata } from "next";
import { ArrowRight, Check, Clapperboard, ImageIcon, Link2, Lock, Scissors, Sparkles, Zap } from "lucide-react";
import { OFERTA_PRUEBA_ACTIVA, PACK_PRUEBA, creditCost, getModel } from "@/app/lib/catalog";
import { redirect } from "next/navigation";
import { EDITAR_PRECIOS } from "@/app/lib/editar";
import { EventoAlVer } from "@/app/components/PixelStudio";
import BotonGoogle, { LogoGoogle } from "./BotonGoogle";

// Landing pública de la oferta de entrada de los anuncios (campaña "Studio $1", CP5): explica el $1 ANTES
// de pedir la cuenta. El botón abre el registro y, al terminar, lleva a /creditos?oferta=1 (pago de $1).
// Cifras sacadas del catálogo (no escritas a mano): PACK_PRUEBA, EDITAR_PRECIOS.clips, Foto Flash, Cine Lite.
// Políticas de Meta: sin promesas de dinero, sin cuentas ni volumen masivo, sin logos ni personajes de terceros
// (por eso aquí NO van las imágenes idea-gta6-*).
// v2 (02-12, Dante: "la siento poco llamativa"): precio gigante tipo cupón, celulares con videos en loop,
// demo animada "pega un link → clips", cinta de ejemplos y barra fija con el botón en celular.

const C = PACK_PRUEBA.credits;
const P = PACK_PRUEBA.priceUsd;
const FOTO = getModel("z-image")!;
const CINE = getModel("veo-lite")!;
const COSTO_FOTO = creditCost(FOTO, { aspect: "9:16" });
const SEG_CINE = 6;
const COSTO_CINE = creditCost(CINE, { aspect: "9:16", duration: SEG_CINE, resolution: "720p" });
const VIDEOS_CLIPS = Math.floor(C / EDITAR_PRECIOS.clips);
const FOTOS = Math.floor(C / COSTO_FOTO);


const TITULO = `Prueba TrustFarm Studio: ${C} créditos por $${P}`;
const DESCRIPCION = `Pega el link de tu video y saca clips verticales con subtítulos, o crea escenas con IA. ${C} créditos por $${P}, una sola vez por cuenta. Los créditos no vencen.`;

export const metadata: Metadata = {
  title: TITULO,
  description: DESCRIPCION,
  alternates: { canonical: "/prueba" },
  openGraph: { title: TITULO, description: DESCRIPCION, url: "/prueba", images: ["/showcase/idea-gta6-video-hombre-florida.jpg"] },
};

// Ejemplos estilo GTA hechos con Studio (public/showcase): estética Vice City propia, sin arte ni logos oficiales de Rockstar.
const TELEFONOS = [
  { v: "idea-gta6-video-lucia-playa", giro: "-rotate-6 translate-y-6", delay: "0s" },
  { v: "idea-gta6-video-hombre-florida", giro: "z-10 scale-110", delay: "1.2s" },
  { v: "idea-gta6-video-pareja-pantalla-carga", giro: "rotate-6 translate-y-6", delay: "2.4s" },
];
const CINTA = [
  "idea-gta6-atraco-crew", "idea-gta6-lucia-playa", "idea-gta6-magnate-lujo", "idea-gta6-video-jason-3d", "idea-gta6-banda-cayos",
  "idea-gta6-hombre-florida", "idea-gta6-video-lucia-3d", "idea-gta6-jason-muelle", "idea-gta6-tu-en-gta6", "idea-gta6-pareja-pantalla-carga",
];

const USOS = [
  {
    icon: Scissors,
    num: VIDEOS_CLIPS,
    unidad: VIDEOS_CLIPS === 1 ? "video largo → clips" : "videos largos → clips",
    texto: "Pega el link de tu gameplay, stream o clase. La IA encuentra los mejores momentos y los corta en clips verticales con subtítulos.",
    costo: `${EDITAR_PRECIOS.clips} créditos por video`,
    color: "from-cyan-400 to-blue-500",
  },
  {
    icon: ImageIcon,
    num: FOTOS,
    unidad: FOTOS === 1 ? "imagen con IA" : "imágenes con IA",
    texto: `Fotos realistas en segundos con ${FOTO.name}: personajes, escenas y portadas.`,
    costo: `${COSTO_FOTO} crédito${COSTO_FOTO === 1 ? "" : "s"} por imagen`,
    color: "from-fuchsia-400 to-pink-500",
  },
  {
    icon: Clapperboard,
    num: 1,
    unidad: `escena de video de ${SEG_CINE} s con audio`,
    texto: `Con ${CINE.name}: tu primera frutinovela o un gancho para tus videos.`,
    costo: `${COSTO_CINE} créditos`,
    color: "from-amber-300 to-orange-500",
  },
];

const FAQ = [
  { q: `¿Qué recibo por $${P}?`, a: `${C} créditos en tu cuenta de TrustFarm Studio para usarlos en clips, imágenes o videos con IA.` },
  { q: "¿Los créditos vencen?", a: "No. Quedan en tu cuenta hasta que los uses." },
  { q: "¿Puedo comprar la oferta varias veces?", a: "No: es una sola vez por cuenta y por tarjeta. Después puedes seguir con un paquete o el plan mensual." },
  { q: "¿Se renueva o me cobran algo después?", a: `No. Es un pago único de $${P}, sin suscripción.` },
  { q: "¿Y si una generación falla?", a: "Si la IA no entrega el resultado, los créditos vuelven a tu saldo automáticamente." },
];

function Cta({ className = "", grande = false }: { className?: string; grande?: boolean }) {
  return (
    <BotonGoogle className={`group relative inline-flex items-center justify-center gap-2 overflow-hidden rounded-2xl bg-gradient-to-r from-cyan-400 via-blue-500 to-fuchsia-500 font-bold text-white shadow-[0_0_40px_-6px_rgba(34,211,238,0.7)] transition hover:scale-[1.03] animate-pan ${
        grande ? "px-8 py-5 text-lg" : "px-6 py-4 text-base"
      } ${className}`}
    >
      <span className="pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-white/35 blur-md animate-shine" />
      <span className="relative grid h-7 w-7 place-items-center rounded-full bg-white"><LogoGoogle size={18} /></span>
      <span className="relative">Probar por ${P} con Google</span>
      <ArrowRight size={20} className="relative transition group-hover:translate-x-1" />
    </BotonGoogle>
  );
}

function Telefono({ v, className = "", delay = "0s" }: { v: string; className?: string; delay?: string }) {
  return (
    <div className={`animate-float ${className}`} style={{ animationDelay: delay }}>
      <div className="w-[150px] overflow-hidden rounded-[1.8rem] border-[5px] border-zinc-800 bg-black shadow-2xl shadow-cyan-500/20 sm:w-[190px]">
        <video
          src={`/showcase/${v}.mp4`}
          poster={`/showcase/${v}.jpg`}
          autoPlay
          muted
          loop
          playsInline
          preload="metadata"
          className="aspect-[9/16] w-full object-cover"
        />
      </div>
    </div>
  );
}

export default function PruebaPage() {
  // Oferta apagada (10-12-2026): quien llegue por un anuncio viejo va a los precios (plan $20).
  if (!OFERTA_PRUEBA_ACTIVA) redirect("/#precios");
  return (
    <div className="overflow-x-clip pb-24 md:pb-0">
      <EventoAlVer evento="ViewContent" datos={{ content_name: "oferta-1", value: P, currency: "USD" }} />

      {/* Cinta superior */}
      <div className="animate-pan bg-gradient-to-r from-cyan-500 via-blue-600 to-fuchsia-600 py-2 text-center text-xs font-bold uppercase tracking-[0.2em] text-white sm:text-sm">
        🎁 Oferta de bienvenida · solo 1 por cuenta
      </div>

      {/* HERO */}
      <section className="relative">
        <div className="pointer-events-none absolute -left-40 top-0 h-[500px] w-[500px] rounded-full bg-cyan-500/20 blur-[120px]" />
        <div className="pointer-events-none absolute -right-40 top-40 h-[500px] w-[500px] rounded-full bg-fuchsia-600/20 blur-[120px]" />

        <div className="relative mx-auto grid max-w-6xl items-center gap-12 px-4 pb-12 pt-10 lg:grid-cols-[1.1fr_1fr] lg:pt-16">
          <div className="text-center lg:text-left">
            <p className="inline-flex items-center gap-2 rounded-full border border-cyan-400/40 bg-cyan-400/10 px-3 py-1 text-xs font-semibold text-cyan-300">
              <Sparkles size={14} /> TrustFarm Studio
            </p>
            <h1 className="mt-4 text-4xl font-black leading-[1.05] tracking-tight sm:text-6xl">
              Pega un link.
              <br />
              <span className="bg-gradient-to-r from-cyan-300 via-blue-400 to-fuchsia-400 bg-clip-text text-transparent">
                Saca tus clips.
              </span>
            </h1>
            <p className="mx-auto mt-4 max-w-lg text-lg text-mute lg:mx-0">
              Tu gameplay, stream o clase convertido en clips verticales con subtítulos, listos para TikTok, Reels y Shorts.
              Sin editar nada a mano.
            </p>

            {/* Cupón del precio */}
            <div className="relative mx-auto mt-8 max-w-md rounded-3xl bg-gradient-to-r from-cyan-400 via-blue-500 to-fuchsia-500 p-[2px] animate-pan lg:mx-0">
              <div className="flex items-center justify-between gap-4 rounded-[calc(1.5rem-2px)] bg-bg/95 px-6 py-5">
                <div className="text-left">
                  <p className="text-xs font-bold uppercase tracking-widest text-mute">Pruébalo con</p>
                  <p className="text-3xl font-black">{C} créditos</p>
                  <p className="mt-1 text-xs text-mute">Pago único · no vencen</p>
                </div>
                <div className="border-l border-dashed border-line pl-5 text-right">
                  <p className="text-xs font-bold uppercase tracking-widest text-mute">por solo</p>
                  <p className="bg-gradient-to-b from-white to-cyan-300 bg-clip-text text-7xl font-black leading-none text-transparent drop-shadow-[0_0_25px_rgba(34,211,238,0.6)]">
                    ${P}
                  </p>
                </div>
              </div>
            </div>

            <div className="mt-6 flex flex-col items-center gap-3 lg:items-start">
              <Cta grande className="w-full max-w-md" />
              <p className="flex items-center gap-1.5 text-xs text-mute">
                <Lock size={12} /> Pago seguro con tarjeta · sin suscripción ·{" "}
                <Link href={`/entrar?next=${encodeURIComponent("/creditos?oferta=1")}`} className="text-brand-2 underline-offset-2 hover:underline">
                  ¿Ya tienes cuenta?
                </Link>
              </p>
            </div>
          </div>

          {/* Celulares con videos */}
          <div className="flex items-center justify-center -space-x-8 sm:-space-x-6">
            {TELEFONOS.map((t) => (
              <Telefono key={t.v} v={t.v} className={t.giro} delay={t.delay} />
            ))}
          </div>
        </div>
      </section>

      {/* Demo animada: link → clips */}
      <section className="mx-auto max-w-5xl px-4 py-12">
        <div className="rounded-3xl border border-line bg-panel/80 p-6 sm:p-10">
          <p className="eyebrow text-center">Así de fácil</p>
          <div className="mt-6 grid items-center gap-6 md:grid-cols-[1fr_auto_1fr]">
            <div className="flex items-center gap-3 rounded-2xl border border-cyan-400/40 bg-bg px-4 py-4 shadow-[0_0_30px_-10px_rgba(34,211,238,0.6)]">
              <Link2 size={20} className="shrink-0 text-cyan-300" />
              <span className="overflow-hidden whitespace-nowrap border-r-2 border-cyan-300 font-mono text-sm text-ink animate-typing">
                youtube.com/watch?v=mi-gameplay
              </span>
            </div>
            <div className="flex justify-center">
              <span className="grid h-12 w-12 place-items-center rounded-full bg-gradient-to-r from-cyan-400 to-fuchsia-500 text-white">
                <Zap size={22} />
              </span>
            </div>
            <div className="flex justify-center gap-3">
              {["idea-gta6-atraco-crew", "idea-gta6-video-lucia-playa", "idea-gta6-magnate-lujo"].map((v, i) => (
                <div
                  key={v}
                  className="w-20 overflow-hidden rounded-xl border-2 border-cyan-400/50 animate-pop sm:w-24"
                  style={{ animationDelay: `${i * 0.25}s` }}
                >
                  <img src={`/showcase/${v}.jpg`} alt="" className="aspect-[9/16] w-full object-cover" />
                  <p className="bg-cyan-400 py-0.5 text-center text-[10px] font-bold text-black">CLIP {i + 1}</p>
                </div>
              ))}
            </div>
          </div>
          <p className="mt-6 text-center text-sm text-mute">
            Pegas el link → la IA elige los mejores momentos → descargas tus clips con subtítulos.
          </p>
        </div>
      </section>

      {/* Qué puedes hacer */}
      <section className="mx-auto max-w-6xl px-4 py-12">
        <h2 className="text-center text-3xl font-black tracking-tight sm:text-4xl">
          Con tus {C} créditos puedes hacer
        </h2>
        <p className="mt-2 text-center text-mute">Elige una opción o combínalas.</p>
        <div className="mt-8 grid gap-5 md:grid-cols-3">
          {USOS.map(({ icon: Icon, num, unidad, texto, costo, color }) => (
            <div key={unidad} className="group relative overflow-hidden rounded-3xl border border-line bg-panel p-6 transition hover:-translate-y-1 hover:border-cyan-400/50">
              <div className={`pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full bg-gradient-to-br ${color} opacity-20 blur-2xl transition group-hover:opacity-40`} />
              <Icon size={26} className="text-brand-2" />
              <p className={`mt-4 bg-gradient-to-r ${color} bg-clip-text text-6xl font-black leading-none text-transparent`}>{num}</p>
              <h3 className="mt-2 text-lg font-bold">{unidad}</h3>
              <p className="mt-2 text-sm text-mute">{texto}</p>
              <p className="mt-4 inline-block rounded-full bg-panel-2 px-3 py-1 text-xs font-semibold text-mute">{costo}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Cinta de ejemplos */}
      <section className="py-12">
        <h2 className="px-4 text-center text-3xl font-black tracking-tight sm:text-4xl">Hecho con TrustFarm Studio</h2>
        <div className="relative mt-8 overflow-hidden [mask-image:linear-gradient(to_right,transparent,black_8%,black_92%,transparent)]">
          <div className="flex w-max gap-4 animate-marquee">
            {[...CINTA, ...CINTA].map((v, i) => (
              <div key={i} className="w-36 shrink-0 overflow-hidden rounded-2xl border border-line sm:w-44">
                <img src={`/showcase/${v}.jpg`} alt="" loading="lazy" className="aspect-[9/16] w-full object-cover" />
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 3 pasos */}
      <section className="mx-auto max-w-5xl px-4 py-12">
        <div className="grid gap-4 sm:grid-cols-3">
          {[
            ["1", "Crea tu cuenta", "Con Google o email, en 1 minuto."],
            ["2", `Pagas $${P}`, "Con tarjeta. Los créditos llegan al toque."],
            ["3", "Creas", "Úsalos cuando quieras: no vencen."],
          ].map(([n, t, d]) => (
            <div key={n} className="flex items-start gap-4 rounded-2xl border border-line bg-panel p-5">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-gradient-to-br from-cyan-400 to-blue-600 text-lg font-black text-white">
                {n}
              </span>
              <div>
                <h3 className="font-bold">{t}</h3>
                <p className="mt-1 text-sm text-mute">{d}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* FAQ */}
      <section className="mx-auto max-w-3xl px-4 py-12">
        <h2 className="text-center text-3xl font-black tracking-tight">Preguntas frecuentes</h2>
        <div className="mt-6 space-y-3">
          {FAQ.map((f) => (
            <details key={f.q} className="group rounded-2xl border border-line bg-panel p-4 open:border-cyan-400/40">
              <summary className="cursor-pointer list-none font-semibold">
                <span className="mr-2 text-cyan-300 group-open:hidden">+</span>
                <span className="mr-2 hidden text-cyan-300 group-open:inline">−</span>
                {f.q}
              </summary>
              <p className="mt-2 text-sm text-mute">{f.a}</p>
            </details>
          ))}
        </div>
      </section>

      {/* Cierre */}
      <section className="mx-auto max-w-4xl px-4 pb-20 pt-6">
        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-blue-600 via-blue-700 to-fuchsia-700 p-8 text-center sm:p-12">
          <div className="pointer-events-none absolute -top-20 left-1/2 h-60 w-60 -translate-x-1/2 rounded-full bg-cyan-300/30 blur-3xl" />
          <p className="relative text-sm font-bold uppercase tracking-widest text-cyan-100">Tu primer video en clips</p>
          <p className="relative mt-2 text-5xl font-black text-white sm:text-6xl">
            {C} créditos · ${P}
          </p>
          <ul className="relative mx-auto mt-5 flex max-w-lg flex-wrap justify-center gap-x-5 gap-y-2 text-sm text-blue-100">
            {["No vencen", "Pago único", "Sin suscripción"].map((t) => (
              <li key={t} className="flex items-center gap-1.5">
                <Check size={16} /> {t}
              </li>
            ))}
          </ul>
          <BotonGoogle className="relative mt-8 inline-flex items-center gap-2 rounded-2xl bg-white px-8 py-4 text-lg font-black text-blue-700 shadow-xl transition hover:scale-[1.03]"
          >
            <LogoGoogle size={22} /> Probar por ${P} con Google <ArrowRight size={20} />
          </BotonGoogle>
          <p className="relative mt-3 text-xs text-blue-100/80">Una sola vez por cuenta y por tarjeta.</p>
        </div>
      </section>

      {/* Barra fija en celular */}
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-bg/90 p-3 backdrop-blur md:hidden">
        <BotonGoogle className="flex w-full items-center justify-between rounded-2xl bg-gradient-to-r from-cyan-400 via-blue-500 to-fuchsia-500 px-5 py-3.5 font-bold text-white animate-pan"
        >
          <span>
            {C} créditos por <span className="text-xl font-black">${P}</span>
          </span>
          <span className="flex items-center gap-1">
            <span className="grid h-6 w-6 place-items-center rounded-full bg-white"><LogoGoogle size={15} /></span> Probar <ArrowRight size={18} />
          </span>
        </BotonGoogle>
      </div>
    </div>
  );
}
