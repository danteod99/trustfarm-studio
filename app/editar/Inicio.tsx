"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Clapperboard, Copy, Film, Scissors, Trash2 } from "lucide-react";
import VideoPicker from "@/app/editar/VideoPicker";
import { ErrorBox } from "@/app/editar/ToolHeader";
import EnviarAGranja from "@/app/editar/EnviarAGranja";
import { useEditar } from "@/app/editar/EditarContexto";
import { fmtMB } from "@/app/lib/video";

/** Qué se le puede hacer a un video subido aquí (las herramientas que reciben archivos). */
const ACCIONES = [
  { href: "/editar/variaciones", icon: Copy, titulo: "Variaciones únicas", texto: "Una versión distinta para cada cuenta (color, tono, volumen, pantalla real).", maxMB: 200, varios: true },
  { href: "/editar/cortos", icon: Scissors, titulo: "Editor de cortos", texto: "Quita silencios y retomas, y le pone subtítulos estilo TikTok.", maxMB: 200, varios: true },
  { href: "/editar/clips", icon: Clapperboard, titulo: "Multiclipping", texto: "Saca los mejores momentos de un video largo en clips verticales.", maxMB: 3000, varios: false },
];

// Inicio de Editar: el editor sube su video a la derecha y elige qué hacerle (o lo envía directo a la granja).
export default function Inicio() {
  const router = useRouter();
  const { dejar } = useEditar();
  const [files, setFiles] = useState<File[]>([]);
  const [error, setError] = useState<string | null>(null);
  const pesoMax = Math.max(0, ...files.map((f) => f.size)) / 1024 / 1024;

  const abrir = (href: string, varios: boolean) => {
    dejar(varios ? files : files.slice(0, 1));
    router.push(href);
  };

  return (
    <div className="space-y-5">
      <div>
        <p className="eyebrow">Editar</p>
        <h1 className="mt-1 text-2xl font-bold sm:text-3xl">Sube tu video</h1>
        <p className="mt-1 text-sm text-mute">Elige qué hacerle y envía el resultado a la PC de la granja, a las cuentas para las que lo hiciste.</p>
      </div>

      <VideoPicker
        multiple
        maxMB={3000}
        onFiles={(fs) => { setError(null); setFiles((p) => [...p, ...fs.filter((f) => !p.some((x) => x.name === f.name && x.size === f.size))]); }}
        onError={setError}
        title={files.length ? "Agregar más videos" : "Suelta tus videos aquí o haz clic para elegir"}
        hint="MP4, MOV o WebM · también puedes traerlos de tu galería del Estudio"
      />

      {error && <ErrorBox msg={error} onClose={() => setError(null)} />}

      {files.length > 0 && (
        <>
          <div className="card p-4">
            <div className="mb-2 flex items-center justify-between">
              <p className="text-sm font-semibold">{files.length} video{files.length === 1 ? "" : "s"}</p>
              <button onClick={() => setFiles([])} className="flex items-center gap-1 text-xs text-mute hover:text-red-300"><Trash2 size={13} /> Quitar todos</button>
            </div>
            <ul className="divide-y divide-line text-sm">
              {files.map((f, i) => (
                <li key={`${f.name}-${i}`} className="flex items-center justify-between gap-3 py-1.5">
                  <span className="truncate">{f.name}</span>
                  <span className="flex shrink-0 items-center gap-3 text-xs text-mute">
                    {fmtMB(f.size)}
                    <button onClick={() => setFiles((p) => p.filter((_, j) => j !== i))} aria-label={`Quitar ${f.name}`} className="hover:text-red-300"><Trash2 size={13} /></button>
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <p className="mb-2 text-sm font-semibold">¿Qué le quieres hacer?</p>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {ACCIONES.map((a) => {
                const muyGrande = pesoMax > a.maxMB;
                return (
                  <button
                    key={a.href}
                    onClick={() => abrir(a.href, a.varios)}
                    disabled={muyGrande}
                    title={muyGrande ? `Máximo ${a.maxMB} MB por video` : undefined}
                    className="card flex flex-col items-start gap-2 p-4 text-left transition hover:border-brand disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-brand/40 bg-brand/10 text-brand-2"><a.icon size={17} /></span>
                    <span className="font-semibold">{a.titulo}</span>
                    <span className="text-xs text-mute">{a.texto}</span>
                    {!a.varios && files.length > 1 && <span className="text-[11px] text-amber-300">Usa solo el primer video</span>}
                    {muyGrande && <span className="text-[11px] text-amber-300">Máximo {a.maxMB} MB por video</span>}
                  </button>
                );
              })}
              <div className="card flex flex-col items-start gap-2 border-brand/40 p-4">
                <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-brand/40 bg-brand/10 text-brand-2"><Film size={17} /></span>
                <span className="font-semibold">Ya está listo</span>
                <span className="text-xs text-mute">Envíalo tal cual a la granja, a las cuentas que elijas.</span>
                <EnviarAGranja videos={files.map((f) => ({ nombre: f.name, obtener: async () => f }))} className="mt-auto !py-2 text-sm" />
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
