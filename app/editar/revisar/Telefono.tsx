"use client";

import { useEffect, useRef, useState } from "react";
import {
  Bookmark, Camera, Forward, Heart, Home, Inbox, MessageCircle, MoreHorizontal, Music2, Pause, Play, Plus, Repeat2,
  Search, Send, Share2, ThumbsDown, ThumbsUp, User, Users, Volume2, VolumeX,
} from "lucide-react";
import type { Network } from "@/app/lib/granja";
import { ZONAS_UI } from "@/app/lib/crm-core";

interface Props {
  red: Network;
  src: string | null;
  handle: string;
  caption: string;
  zonas: boolean;
}

// Vista previa aproximada de cómo se ve el video en cada app (interfaz encima del video, 9:16).
// No es la app real: sirve para revisar que textos y caras no queden tapados por botones y caption.
export default function Telefono({ red, src, handle, caption, zonas }: Props) {
  const ref = useRef<HTMLVideoElement>(null);
  const [pausado, setPausado] = useState(false);
  const [mudo, setMudo] = useState(true);

  useEffect(() => { setPausado(false); }, [src]);

  const toggle = () => {
    const v = ref.current;
    if (!v) return;
    if (v.paused) { v.play().catch(() => {}); setPausado(false); } else { v.pause(); setPausado(true); }
  };

  const z = ZONAS_UI[red];
  const cap = caption.replace(/\s+/g, " ").trim();

  return (
    <div className="relative mx-auto aspect-[9/19.5] w-full max-w-[300px] overflow-hidden rounded-[2.2rem] border-[6px] border-neutral-800 bg-black text-white shadow-2xl">
      {/* Video */}
      <div className="absolute inset-x-0 top-0 bottom-[7%]">
        {src ? (
          <video ref={ref} src={src} autoPlay muted={mudo} loop playsInline onClick={toggle} className="h-full w-full cursor-pointer object-cover" />
        ) : (
          <div className="grid h-full place-items-center text-xs text-white/60">Video no disponible</div>
        )}
        {pausado && <Play size={54} className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 opacity-80" fill="white" />}

        {zonas && (
          <div className="pointer-events-none absolute inset-0">
            <div className="absolute inset-x-0 top-0 bg-red-500/30" style={{ height: `${z.arriba}%` }} />
            <div className="absolute inset-x-0 bottom-0 bg-red-500/30" style={{ height: `${z.abajo}%` }} />
            <div className="absolute right-0 bg-red-500/30" style={{ top: `${z.arriba}%`, bottom: `${z.abajo}%`, width: `${z.derecha}%` }} />
          </div>
        )}

        <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/35 via-transparent via-25% to-black/55" />

        {red === "tiktok" && <TikTok handle={handle} cap={cap} />}
        {red === "instagram" && <Instagram handle={handle} cap={cap} />}
        {red === "facebook" && <Facebook handle={handle} cap={cap} />}
        {red === "youtube" && <Shorts handle={handle} cap={cap} />}
      </div>

      {/* Barra inferior de la app */}
      <div className="absolute inset-x-0 bottom-0 flex h-[7%] items-center justify-around border-t border-white/10 bg-black text-white/90">
        {red === "tiktok" && (<><Home size={17} /><Users size={17} /><span className="grid h-5 w-8 place-items-center rounded-md bg-white text-black"><Plus size={14} /></span><Inbox size={17} /><User size={17} /></>)}
        {red === "instagram" && (<><Home size={17} /><Search size={17} /><Plus size={17} /><Repeat2 size={17} /><User size={17} /></>)}
        {red === "facebook" && (<><Home size={17} /><Users size={17} /><Play size={17} /><Inbox size={17} /><User size={17} /></>)}
        {red === "youtube" && (<><Home size={17} /><Repeat2 size={17} /><Plus size={19} /><Inbox size={17} /><User size={17} /></>)}
      </div>

      {src && (
        <button onClick={() => setMudo((m) => !m)} aria-label={mudo ? "Activar sonido" : "Silenciar"} className="absolute left-3 top-[13%] z-10 rounded-full bg-black/50 p-1.5">
          {mudo ? <VolumeX size={14} /> : <Volume2 size={14} />}
        </button>
      )}
      {src && (
        <button onClick={toggle} aria-label={pausado ? "Reproducir" : "Pausar"} className="absolute left-12 top-[13%] z-10 rounded-full bg-black/50 p-1.5">
          {pausado ? <Play size={14} /> : <Pause size={14} />}
        </button>
      )}
    </div>
  );
}

const Avatar = ({ handle, size = 30 }: { handle: string; size?: number }) => (
  <span className="grid shrink-0 place-items-center rounded-full border border-white/70 bg-gradient-to-br from-sky-400 to-violet-500 font-bold uppercase" style={{ width: size, height: size, fontSize: size * 0.42 }}>
    {handle.replace(/^@/, "").charAt(0) || "?"}
  </span>
);

const Accion = ({ icon, n }: { icon: React.ReactNode; n?: string }) => (
  <div className="flex flex-col items-center gap-0.5 text-[10px] font-semibold drop-shadow">{icon}{n && <span>{n}</span>}</div>
);

function TikTok({ handle, cap }: { handle: string; cap: string }) {
  return (
    <div className="pointer-events-none absolute inset-0">
      <div className="absolute inset-x-0 top-3 flex items-center justify-center gap-4 text-[13px] font-semibold">
        <span className="text-white/60">Siguiendo</span><span className="border-b-2 border-white pb-0.5">Para ti</span>
        <Search size={16} className="absolute right-3" />
      </div>
      <div className="absolute bottom-3 right-2 flex flex-col items-center gap-3.5">
        <div className="relative mb-1"><Avatar handle={handle} size={36} /><span className="absolute -bottom-1.5 left-1/2 grid h-4 w-4 -translate-x-1/2 place-items-center rounded-full bg-[#fe2c55]"><Plus size={10} /></span></div>
        <Accion icon={<Heart size={26} fill="white" />} n="12,4 K" />
        <Accion icon={<MessageCircle size={25} fill="white" />} n="318" />
        <Accion icon={<Bookmark size={24} fill="white" />} n="1.024" />
        <Accion icon={<Forward size={25} fill="white" />} n="207" />
        <span className="mt-1 grid h-8 w-8 place-items-center rounded-full border-[5px] border-neutral-700 bg-neutral-900"><Music2 size={11} /></span>
      </div>
      <div className="absolute bottom-3 left-3 right-16 space-y-1 text-[12px] drop-shadow">
        <p className="font-bold">@{handle}</p>
        {cap && <p className="line-clamp-2 leading-snug">{cap}</p>}
        <p className="flex items-center gap-1 text-[11px]"><Music2 size={11} /> sonido original - {handle}</p>
      </div>
    </div>
  );
}

function Instagram({ handle, cap }: { handle: string; cap: string }) {
  return (
    <div className="pointer-events-none absolute inset-0">
      <div className="absolute inset-x-3 top-3 flex items-center justify-between text-[16px] font-bold">
        <span>Reels</span><Camera size={20} />
      </div>
      <div className="absolute bottom-3 right-2 flex flex-col items-center gap-4">
        <Accion icon={<Heart size={24} />} n="8.931" />
        <Accion icon={<MessageCircle size={24} className="-scale-x-100" />} n="142" />
        <Accion icon={<Repeat2 size={24} />} n="57" />
        <Accion icon={<Send size={23} />} n="96" />
        <MoreHorizontal size={20} />
        <span className="h-7 w-7 rounded-md border-2 border-white bg-gradient-to-br from-sky-400 to-violet-500" />
      </div>
      <div className="absolute bottom-3 left-3 right-14 space-y-1.5 text-[12px] drop-shadow">
        <p className="flex items-center gap-2 font-semibold"><Avatar handle={handle} size={26} /> {handle} <span className="rounded-md border border-white/80 px-2 py-0.5 text-[11px]">Seguir</span></p>
        {cap && <p className="line-clamp-1">{cap}</p>}
        <p className="flex w-fit items-center gap-1 rounded-full bg-white/20 px-2 py-0.5 text-[10px]"><Music2 size={10} /> {handle} · Audio original</p>
      </div>
    </div>
  );
}

function Facebook({ handle, cap }: { handle: string; cap: string }) {
  return (
    <div className="pointer-events-none absolute inset-0">
      <div className="absolute inset-x-3 top-3 flex items-center justify-between text-[16px] font-bold">
        <span>Reels</span><span className="flex gap-3"><Search size={18} /><User size={18} /></span>
      </div>
      <div className="absolute bottom-3 right-2 flex flex-col items-center gap-4">
        <Accion icon={<ThumbsUp size={24} />} n="4,2 mil" />
        <Accion icon={<MessageCircle size={24} />} n="88" />
        <Accion icon={<Share2 size={23} />} n="31" />
        <MoreHorizontal size={20} />
      </div>
      <div className="absolute bottom-3 left-3 right-14 space-y-1.5 text-[12px] drop-shadow">
        <p className="flex items-center gap-2 font-semibold"><Avatar handle={handle} size={26} /> {handle} · <span className="text-[#4599ff]">Seguir</span></p>
        {cap && <p className="line-clamp-2 leading-snug">{cap}</p>}
        <p className="flex items-center gap-1 text-[10px] text-white/90"><Music2 size={10} /> {handle} · Audio original</p>
      </div>
    </div>
  );
}

function Shorts({ handle, cap }: { handle: string; cap: string }) {
  return (
    <div className="pointer-events-none absolute inset-0">
      <div className="absolute inset-x-3 top-3 flex items-center justify-end gap-4"><Search size={18} /><MoreHorizontal size={18} className="rotate-90" /></div>
      <div className="absolute bottom-3 right-2 flex flex-col items-center gap-4">
        <Accion icon={<ThumbsUp size={23} fill="white" />} n="2,1 K" />
        <Accion icon={<ThumbsDown size={23} fill="white" />} n="No me gusta" />
        <Accion icon={<MessageCircle size={23} fill="white" />} n="64" />
        <Accion icon={<Forward size={23} fill="white" />} n="Compartir" />
        <Accion icon={<Repeat2 size={23} />} n="Remix" />
        <span className="h-7 w-7 rounded-md border-2 border-white bg-gradient-to-br from-sky-400 to-violet-500" />
      </div>
      <div className="absolute bottom-3 left-3 right-16 space-y-1.5 text-[12px] drop-shadow">
        <p className="flex items-center gap-2 font-semibold"><Avatar handle={handle} size={26} /> @{handle} <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] text-black">Suscribirme</span></p>
        {cap && <p className="line-clamp-2 leading-snug">{cap}</p>}
      </div>
    </div>
  );
}
