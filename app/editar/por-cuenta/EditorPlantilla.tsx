"use client";

import { useEffect, useState, type Dispatch, type SetStateAction } from "react";
import { Loader2, Palette, RotateCcw, Save, X } from "lucide-react";
import { ErrorBox } from "@/app/editar/ToolHeader";
import { RED_CRM } from "@/app/lib/crm-core";
import { IDIOMAS, TONOS, type Idioma } from "@/app/lib/granja-ganchos";
import { LOOKS, cssFiltro, plantillaPorDefecto, type Plantilla, type Tamano } from "@/app/lib/plantillas";
import { crmFetch, type Cuenta } from "@/app/editar/revisar/tipos";
import { Colores, Pantallita } from "@/app/editar/por-cuenta/Muestra";

interface Props {
  espacio: string;
  cuenta: Cuenta;
  plantilla: Plantilla;
  /** Clip de muestra (URL local) para ver el look sobre un video real. */
  muestra?: string | null;
  onGuardada: (p: Plantilla) => void;
  onClose: () => void;
  /** Cómo guardar (por defecto, PUT directo a la API). */
  guardar?: (p: Plantilla) => Promise<Plantilla>;
}

const FONDO = "linear-gradient(160deg,#f59e0b 0%,#ef4444 30%,#a855f7 60%,#0ea5e9 100%)";

// Plantilla de una cuenta: colores (look), zoom, velocidad, gancho con IA, subtítulos, marca de agua y caption.
// Se configura una vez; luego en «Crear por cuenta» cada video sale con la plantilla de su cuenta.
export default function EditorPlantilla({ espacio, cuenta, plantilla, muestra, onGuardada, onClose, guardar: guardarFn }: Props) {
  const [p, setP] = useState<Plantilla>(plantilla);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && !guardando && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose, guardando]);

  const guardar = async () => {
    setGuardando(true); setError(null);
    try {
      const nueva = guardarFn ? await guardarFn(p) : ((await crmFetch(espacio, "plantillas", { method: "PUT", json: { cuenta_id: cuenta.id, plantilla: p } })).plantilla as Plantilla);
      onGuardada(nueva);
      onClose();
    } catch (e) { setError((e as Error).message); } finally { setGuardando(false); }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/80 backdrop-blur-sm" onClick={() => !guardando && onClose()}>
      <div className="mx-auto my-8 w-[min(860px,94vw)] rounded-2xl border border-line bg-panel p-5" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-lg font-bold">
            <Palette size={18} className="text-brand-2" /> Plantilla de @{cuenta.handle}
            <span className="text-sm font-normal text-mute">· {RED_CRM[cuenta.network]}</span>
          </h2>
          <button onClick={onClose} disabled={guardando} aria-label="Cerrar" className="rounded-lg p-2 text-mute hover:bg-panel-2 hover:text-ink"><X size={18} /></button>
        </div>
        <p className="mt-1 text-sm text-mute">Se configura una sola vez. Cada video que hagas para esta cuenta sale con estos colores y textos.</p>

        <div className="mt-5"><FormPlantilla p={p} setP={setP} cuenta={cuenta} muestra={muestra} /></div>

        {error && <div className="mt-4"><ErrorBox msg={error} onClose={() => setError(null)} /></div>}

        <div className="mt-5 flex justify-end gap-2 border-t border-line pt-4">
          <button onClick={onClose} disabled={guardando} className="btn-ghost">Cancelar</button>
          <button onClick={guardar} disabled={guardando} className="btn-primary">
            {guardando ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />} Guardar plantilla
          </button>
        </div>
      </div>
    </div>
  );
}

/** Formulario de la plantilla (va en la ventana y abierto en «Crear por cuenta»). */
export function FormPlantilla({ p, setP, cuenta, muestra }: {
  p: Plantilla; setP: Dispatch<SetStateAction<Plantilla>>; cuenta: Cuenta; muestra?: string | null;
}) {
  const set = <K extends keyof Plantilla>(k: K, v: Partial<Plantilla[K]> | Plantilla[K]) =>
    setP((x) => ({ ...x, [k]: typeof v === "object" && v !== null ? { ...(x[k] as object), ...v } : v }));

  const seccion = "space-y-2 border-t border-line pt-4";
  const interruptor = (on: boolean, cambiar: (v: boolean) => void, titulo: string, sub: string) => (
    <label className="flex cursor-pointer items-start gap-3">
      <input type="checkbox" checked={on} onChange={(e) => cambiar(e.target.checked)} className="mt-1 h-4 w-4 accent-cyan-400" />
      <span>
        <span className={`text-sm font-semibold ${on ? "text-brand-2" : ""}`}>{titulo}</span>
        <span className="block text-xs text-mute">{sub}</span>
      </span>
    </label>
  );

  return (
    <div className="grid gap-6 md:grid-cols-[1fr_220px]">
      <div className="space-y-4">
        <div className="space-y-2">
          <p className="text-sm font-semibold">Colores (look)</p>
          <div className="grid grid-cols-4 gap-2">
            {LOOKS.map((l) => (
              <button key={l.id} type="button" onClick={() => set("look", l.id)}
                className={`overflow-hidden rounded-lg border text-left transition ${p.look === l.id ? "border-brand-2 ring-1 ring-brand-2" : "border-line hover:border-mute"}`}>
                <span className="block h-10" style={{ background: FONDO, filter: cssFiltro(l) }} />
                <span className="block px-2 py-1 text-[11px]">{l.nombre}</span>
              </button>
            ))}
          </div>
          <div className="grid gap-3 pt-1 sm:grid-cols-2">
            <label className="text-xs text-mute">
              Zoom: <span className="text-ink">{Math.round((p.zoom - 1) * 100)} %</span>
              <input type="range" min={1} max={1.06} step={0.01} value={p.zoom} onChange={(e) => set("zoom", Number(e.target.value))} className="mt-1 w-full accent-cyan-400" />
            </label>
            <label className="text-xs text-mute">
              Velocidad: <span className="text-ink">{p.velocidad.toFixed(2)}×</span>
              <input type="range" min={0.97} max={1.03} step={0.01} value={p.velocidad} onChange={(e) => set("velocidad", Number(e.target.value))} className="mt-1 w-full accent-cyan-400" />
            </label>
          </div>
        </div>

        <div className={seccion}>
          {interruptor(p.gancho.activo, (v) => set("gancho", { activo: v }), "Gancho con IA arriba del video", "Un texto corto distinto para cada video, escrito por la IA en el tono de la cuenta (cobra créditos al crear).")}
          {p.gancho.activo && (
            <div className="space-y-3 pl-7">
              <div className="flex flex-wrap gap-3">
                <label className="text-xs text-mute">Tono
                  <select value={p.gancho.tono} onChange={(e) => set("gancho", { tono: e.target.value })} className="input mt-1 !py-1.5 text-sm">
                    {TONOS.map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                </label>
                <label className="text-xs text-mute">Idioma
                  <select value={p.gancho.idioma} onChange={(e) => set("gancho", { idioma: e.target.value as Idioma })} className="input mt-1 !py-1.5 text-sm">
                    {(Object.keys(IDIOMAS) as Idioma[]).map((k) => <option key={k} value={k}>{{ es: "Español", en: "Inglés", pt: "Portugués" }[k]}</option>)}
                  </select>
                </label>
                <label className="text-xs text-mute">Se ve
                  <select value={p.gancho.segundos} onChange={(e) => set("gancho", { segundos: Number(e.target.value) })} className="input mt-1 !py-1.5 text-sm">
                    <option value={0}>Todo el video</option>
                    {[3, 5, 8].map((s) => <option key={s} value={s}>Los primeros {s} s</option>)}
                  </select>
                </label>
              </div>
              <Colores valor={p.gancho.color} onChange={(c) => set("gancho", { color: c })} />
              <label className="flex items-center gap-2 text-xs text-mute">
                <input type="checkbox" checked={p.gancho.fondo} onChange={(e) => set("gancho", { fondo: e.target.checked })} /> Con fondo negro detrás del texto
              </label>
            </div>
          )}
        </div>

        <div className={seccion}>
          {interruptor(p.subtitulos.activo, (v) => set("subtitulos", { activo: v }), "Subtítulos automáticos", "Transcribe lo que se dice y lo pone con el color de la cuenta (cobra por clip, no por cuenta).")}
          {p.subtitulos.activo && (
            <div className="space-y-3 pl-7">
              <Colores valor={p.subtitulos.color} onChange={(c) => set("subtitulos", { color: c })} />
              <div className="flex flex-wrap gap-1.5">
                {(["s", "m", "l"] as Tamano[]).map((t) => (
                  <button key={t} type="button" onClick={() => set("subtitulos", { tamano: t })} className={`chip ${p.subtitulos.tamano === t ? "chip-on" : ""}`}>
                    {{ s: "Chicos", m: "Medianos", l: "Grandes" }[t]}
                  </button>
                ))}
                <span className="w-2" />
                {(["abajo", "centro"] as const).map((pos) => (
                  <button key={pos} type="button" onClick={() => set("subtitulos", { posicion: pos })} className={`chip ${p.subtitulos.posicion === pos ? "chip-on" : ""}`}>
                    {pos === "abajo" ? "Abajo" : "Al centro"}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className={seccion}>
          {interruptor(p.marca.activo, (v) => set("marca", { activo: v }), "Marca de agua", "Texto suave en una esquina (por defecto, el @ de la cuenta).")}
          {p.marca.activo && (
            <input value={p.marca.texto} onChange={(e) => set("marca", { texto: e.target.value })} maxLength={40} placeholder={`@${cuenta.handle}`} className="input ml-7 !w-[calc(100%-1.75rem)] text-sm" />
          )}
        </div>

        <div className={seccion}>
          <p className="text-sm font-semibold">Caption</p>
          <p className="text-xs text-mute">Si la cuenta lleva gancho con IA, la IA también escribe el caption; si no, se usa este texto. Los hashtags se agregan siempre.</p>
          <textarea value={p.caption.base} onChange={(e) => set("caption", { base: e.target.value })} rows={2} maxLength={1500} placeholder="Texto del caption (opcional)" className="input text-sm" />
          <input value={p.caption.hashtags} onChange={(e) => set("caption", { hashtags: e.target.value })} maxLength={300} placeholder="#fitness #gym #motivacion" className="input text-sm" />
        </div>
      </div>

      <div className="space-y-3">
        <div className="md:sticky md:top-4">
          <Pantallita p={p} handle={cuenta.handle} src={muestra} />
          <p className="mt-2 text-center text-[11px] text-mute">Vista aproximada · el video final sale con estos colores</p>
          <button type="button" onClick={() => setP(plantillaPorDefecto(cuenta.id))} className="btn-ghost mt-3 w-full !py-1.5 text-xs">
            <RotateCcw size={13} /> Volver a la de fábrica
          </button>
        </div>
      </div>
    </div>
  );
}
