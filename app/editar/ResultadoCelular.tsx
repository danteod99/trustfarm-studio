"use client";

// Resultado de una herramienta de Editar visto como en TikTok (dentro de un celular), con estilos para aplicar
// antes de aprobar: ✓ aprueba y lo envía a la granja (con la cuenta elegida arriba) y ✗ lo descarta.

import { useEffect, useRef, useState } from "react";
import { Check, Download, Loader2, X, ZoomIn } from "lucide-react";
import Telefono from "@/app/editar/revisar/Telefono";
import EnviarAGranja, { blobDeUrl } from "@/app/editar/EnviarAGranja";
import { useCuenta } from "@/app/editar/CuentaContexto";
import { MAX_TITULO } from "@/app/lib/crm-core";
import { LOOKS, captionFinal, cssFiltro, getLook } from "@/app/lib/plantillas";
import { loadEngine, onProgress, renderVariation, resetEngine, safeDelete, writeInput } from "@/app/lib/video";

const FONDO = "linear-gradient(160deg,#f59e0b 0%,#ef4444 30%,#a855f7 60%,#0ea5e9 100%)";
const ORIGINAL = "original";

interface Props {
  url: string;
  nombre: string;
  /** Texto bajo el título (duración, peso…). */
  detalle?: string;
  titulo?: string;
  /** Título sugerido para el video (se puede cambiar). */
  tituloVideo?: string;
  onEliminar: () => void;
}

export default function ResultadoCelular({ url, nombre, detalle, titulo = "Video listo", tituloVideo = "", onEliminar }: Props) {
  const { cuenta, plantilla } = useCuenta();
  const [look, setLook] = useState(ORIGINAL);
  const [zoom, setZoom] = useState(false);
  const [versiones, setVersiones] = useState<Record<string, string>>({});
  const [haciendo, setHaciendo] = useState<string | null>(null);
  const [pct, setPct] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [nombreVideo, setNombreVideo] = useState(tituloVideo);
  const versionesRef = useRef(versiones);
  versionesRef.current = versiones;

  // Si cambia el video base (se volvió a editar), las versiones con estilo ya no sirven.
  useEffect(() => {
    setLook(ORIGINAL); setZoom(false);
    return () => { Object.values(versionesRef.current).forEach((u) => URL.revokeObjectURL(u)); setVersiones({}); };
  }, [url]);

  const clave = (l: string, z: boolean) => `${l}|${z ? 1 : 0}`;
  const actual = look === ORIGINAL && !zoom ? url : versiones[clave(look, zoom)] ?? null;

  const aplicar = async (l: string, z: boolean) => {
    if (haciendo) return;
    setLook(l); setZoom(z); setError(null);
    const k = clave(l, z);
    if ((l === ORIGINAL && !z) || versiones[k]) return;
    setHaciendo(k); setPct(0);
    const off = onProgress((r) => setPct(Math.round(r * 100)));
    try {
      const blob = await blobDeUrl(url);
      const { ffmpeg } = await loadEngine();
      await writeInput(ffmpeg, "estilo_in.mp4", blob);
      const out = await renderVariation(ffmpeg, {
        profile: l === ORIGINAL ? { br: 0, co: 1, sa: 1, ga: 1, vo: 1, hue: 0 } : getLook(l).perfil,
        input: "estilo_in.mp4", output: "estilo_out.mp4", zoom: z ? 1.04 : 1, crf: 20,
      });
      await safeDelete(ffmpeg, "estilo_in.mp4", "estilo_out.mp4");
      setVersiones((v) => ({ ...v, [k]: URL.createObjectURL(out) }));
    } catch (e) {
      setError(`No se pudo aplicar el estilo: ${(e as Error).message}`);
      resetEngine();
      setLook(ORIGINAL); setZoom(false);
    } finally {
      off();
      setHaciendo(null);
    }
  };

  const nombreFinal = look === ORIGINAL && !zoom ? nombre : nombre.replace(/(\.[^.]+)?$/, `_${look}${zoom ? "_zoom" : ""}.mp4`);
  const caption = plantilla ? captionFinal(plantilla) : "";

  return (
    <div className="card mt-5 border-emerald-500/40 p-5">
      <p className="mb-4 flex flex-wrap items-center gap-2 font-semibold">
        {titulo}
        {detalle && <span className="text-xs font-normal text-mute">{detalle}</span>}
        {cuenta && <span className="text-xs font-normal text-brand-2">· para @{cuenta.handle}</span>}
      </p>

      <div className="grid gap-6 md:grid-cols-[300px_1fr]">
        <div className="relative">
          <Telefono red={cuenta?.network ?? "tiktok"} src={actual} handle={cuenta?.handle ?? "tu.cuenta"} caption={caption} zonas={false} />
          {haciendo && (
            <div className="absolute inset-0 mx-auto grid max-w-[300px] place-items-center rounded-[2.2rem] bg-black/70 text-center text-sm">
              <span><Loader2 size={22} className="mx-auto mb-2 animate-spin text-brand-2" />Aplicando estilo… {pct}%</span>
            </div>
          )}
        </div>

        <div className="space-y-5">
          <label className="block">
            <span className="text-sm font-semibold">Título del video <span className="text-xs font-normal text-mute">(obligatorio para enviarlo)</span></span>
            <input value={nombreVideo} onChange={(e) => setNombreVideo(e.target.value)} maxLength={MAX_TITULO} placeholder="Escribe el título del video"
              className={`input mt-1 text-sm ${!nombreVideo.trim() ? "!border-amber-500/60" : ""}`} />
          </label>

          <div>
            <p className="text-sm font-semibold">Estilo</p>
            <p className="text-xs text-mute">Toca uno y se aplica al video para verlo antes de aprobar (se hace en tu computadora, gratis).</p>
            <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-5">
              {[{ id: ORIGINAL, nombre: "Original" }, ...LOOKS].map((l) => (
                <button key={l.id} type="button" onClick={() => aplicar(l.id, zoom)} disabled={!!haciendo}
                  className={`overflow-hidden rounded-lg border text-left transition ${look === l.id ? "border-brand-2 ring-1 ring-brand-2" : "border-line hover:border-mute"}`}>
                  <span className="block h-9" style={{ background: FONDO, filter: l.id === ORIGINAL ? "none" : cssFiltro(getLook(l.id)) }} />
                  <span className="block truncate px-2 py-1 text-[11px]">{l.nombre}</span>
                </button>
              ))}
            </div>
            <button type="button" onClick={() => aplicar(look, !zoom)} disabled={!!haciendo} className={`chip mt-2 inline-flex items-center gap-1.5 ${zoom ? "chip-on" : ""}`}>
              <ZoomIn size={13} /> Acercar un poco
            </button>
          </div>

          {error && <p className="text-sm text-red-400">{error}</p>}

          <div className="space-y-2 border-t border-line pt-4">
            <p className="text-sm font-semibold">¿Lo apruebas?</p>
            <div className="flex flex-wrap items-center gap-2">
              {actual && (
                <EnviarAGranja
                  className="!bg-emerald-500 !text-black hover:!bg-emerald-400"
                  icono={<Check size={17} strokeWidth={3} />}
                  etiqueta="Aprobar y enviar"
                  videos={[{ nombre: nombreFinal, titulo: nombreVideo, obtener: () => blobDeUrl(actual) }]}
                />
              )}
              <button type="button" onClick={onEliminar} disabled={!!haciendo} className="btn-ghost !border-red-500/50 text-red-400 hover:!bg-red-500/10">
                <X size={17} strokeWidth={3} /> Eliminar
              </button>
              {actual && (
                <a href={actual} download={nombreFinal} className="btn-ghost"><Download size={15} /> Descargar</a>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
