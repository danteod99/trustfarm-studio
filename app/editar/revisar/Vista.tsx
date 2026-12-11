"use client";

import { useEffect, useMemo, useState } from "react";
import { Check, Eye, LayoutGrid, Loader2, RotateCcw, Send, Trash2, X } from "lucide-react";
import Telefono from "@/app/editar/revisar/Telefono";
import type { Network } from "@/app/lib/granja";
import {
  ENTREGA_LABEL, ESTADO_LABEL, MAX_CAPTION, MAX_TITULO, RED_CRM, cuentaParaVista, handleDeNombre, redesDeVista,
} from "@/app/lib/crm-core";
import { crmFetch, fmtFecha, fmtMB, type Cuenta, type Persona, type Video } from "@/app/editar/revisar/tipos";

interface Props {
  espacio: string;
  video: Video;
  personas: Persona[];
  cuentas: Cuenta[];
  onClose: () => void;
  onCambio: () => void;
}

// Revisión de un video: vista previa por red (o todas juntas), edición de textos y aprobar / desaprobar.
export default function Vista({ espacio, video, personas, cuentas, onClose, onCambio }: Props) {
  const persona = personas.find((p) => p.id === video.persona_id) ?? null;
  const redes = useMemo(() => redesDeVista(cuentas, video.persona_id), [cuentas, video.persona_id]);
  const [red, setRed] = useState<Network | "todas">(redes[0]);
  const [zonas, setZonas] = useState(false);
  const [titulo, setTitulo] = useState(video.titulo);
  const [caption, setCaption] = useState(video.caption);
  const [elegidas, setElegidas] = useState<string[]>(video.account_ids);
  const [nota, setNota] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);

  const deLaPersona = cuentas.filter((c) => c.persona_id && c.persona_id === video.persona_id);
  const editable = video.status !== "aprobado";
  const cambiado = titulo !== video.titulo || caption !== video.caption || elegidas.join() !== video.account_ids.join();
  const handleDe = (n: Network) => cuentaParaVista(n, cuentas, video.persona_id, elegidas)?.handle ?? handleDeNombre(persona?.name ?? "tu cuenta");

  const accion = async (nombre: string, json: Record<string, unknown>, ok?: () => void) => {
    setBusy(nombre); setError(null);
    try {
      await crmFetch(espacio, `videos/${video.id}`, { method: "PATCH", json });
      onCambio();
      ok?.();
    } catch (e) { setError((e as Error).message); } finally { setBusy(null); }
  };
  const textos = cambiado && editable ? { titulo, caption, account_ids: elegidas } : {};
  const aprobar = () => accion("aprobar", { ...textos, accion: "aprobar", nota }, onClose);
  const rechazar = () => accion("rechazar", { ...textos, accion: "rechazar", nota }, onClose);
  const revisar = () => accion("revisar", { accion: "revisar" });
  const guardar = () => accion("guardar", textos);
  const borrar = async () => {
    if (!confirm("¿Borrar este video? No se puede deshacer.")) return;
    setBusy("borrar"); setError(null);
    try { await crmFetch(espacio, `videos/${video.id}`, { method: "DELETE" }); onCambio(); onClose(); }
    catch (e) { setError((e as Error).message); setBusy(null); }
  };

  const entrega = video.entrega;
  const reenviable = video.status === "aprobado" && (!entrega || entrega.status === "expired" || entrega.status === "failed");
  const cancelable = video.status === "aprobado" && (!entrega || entrega.status === "pending_pickup" || entrega.status === "expired" || entrega.status === "failed");

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/80 backdrop-blur-sm" onClick={onClose}>
      <div className="mx-auto my-6 w-[min(1200px,95vw)] rounded-2xl border border-line bg-panel p-5" onClick={(e) => e.stopPropagation()}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold">{video.titulo || "Video sin título"}</h2>
            <p className="text-xs text-mute">
              {persona?.name ?? "Sin persona"} · subido por {video.uploader_email || "—"} · {fmtFecha(video.created_at)} {video.bytes ? `· ${fmtMB(video.bytes)}` : ""}
            </p>
          </div>
          <button onClick={onClose} aria-label="Cerrar" className="rounded-lg p-2 text-mute hover:bg-panel-2 hover:text-ink"><X size={18} /></button>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-1.5">
          {redes.map((n) => (
            <button key={n} onClick={() => setRed(n)} className={`chip ${red === n ? "chip-on" : ""}`}>{RED_CRM[n]}</button>
          ))}
          {redes.length > 1 && (
            <button onClick={() => setRed("todas")} className={`chip ${red === "todas" ? "chip-on" : ""}`}><LayoutGrid size={13} className="mr-1 inline" />Todas</button>
          )}
          <label className="ml-auto flex cursor-pointer items-center gap-2 text-xs text-mute">
            <input type="checkbox" checked={zonas} onChange={(e) => setZonas(e.target.checked)} /> <Eye size={13} /> Zonas que tapa la app
          </label>
        </div>

        <div className="mt-4 grid gap-6 lg:grid-cols-[1fr_340px]">
          <div className={`grid gap-4 ${red === "todas" ? "sm:grid-cols-2 xl:grid-cols-4" : ""}`}>
            {(red === "todas" ? redes : [red]).map((n) => (
              <div key={n} className="space-y-2">
                {red === "todas" && <p className="text-center text-xs font-semibold text-mute">{RED_CRM[n]}</p>}
                <Telefono red={n} src={video.url} handle={handleDe(n)} caption={caption} zonas={zonas} />
              </div>
            ))}
          </div>

          <div className="space-y-4">
            <div className="rounded-xl border border-line bg-panel-2 p-3 text-sm">
              <p>
                Estado: <b>{ESTADO_LABEL[video.status]}</b>
                {video.reviewer_email && video.status !== "revision" && <span className="text-mute"> · por {video.reviewer_email} {fmtFecha(video.reviewed_at)}</span>}
              </p>
              {video.review_note && video.status !== "revision" && <p className="mt-1 text-xs text-mute">Nota: {video.review_note}</p>}
              {video.status === "aprobado" && (
                <p className="mt-1 text-xs">
                  Granja: <b className={entrega?.status === "delivered" ? "text-emerald-400" : entrega?.status === "expired" || entrega?.status === "failed" ? "text-red-300" : "text-amber-300"}>
                    {entrega ? ENTREGA_LABEL[entrega.status] : "Sin envío"}
                  </b>
                  {entrega?.delivered_at && <span className="text-mute"> · {fmtFecha(entrega.delivered_at)}</span>}
                </p>
              )}
            </div>

            <label className="block text-xs text-mute">
              Título del video (obligatorio)
              <input value={titulo} onChange={(e) => setTitulo(e.target.value)} disabled={!editable} maxLength={MAX_TITULO} className="input mt-1 text-sm" />
            </label>
            <label className="block text-xs text-mute">
              Caption (lo publica la granja tal cual)
              <textarea value={caption} onChange={(e) => setCaption(e.target.value)} disabled={!editable} maxLength={MAX_CAPTION} rows={5} className="input mt-1 text-sm" />
            </label>

            {deLaPersona.length > 0 && (
              <div className="text-xs text-mute">
                Cuentas a las que va
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {deLaPersona.map((c) => {
                    const on = elegidas.includes(c.id);
                    return (
                      <button
                        key={c.id}
                        disabled={!editable}
                        onClick={() => setElegidas(on ? elegidas.filter((x) => x !== c.id) : [...elegidas, c.id])}
                        className={`chip ${on ? "chip-on" : ""}`}
                      >
                        @{c.handle} · {RED_CRM[c.network]}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {editable && (
              <label className="block text-xs text-mute">
                Nota de revisión (opcional; útil al desaprobar)
                <input value={nota} onChange={(e) => setNota(e.target.value)} maxLength={500} placeholder="Ej.: el texto queda tapado por el caption" className="input mt-1 text-sm" />
              </label>
            )}

            {error && <p className="rounded-lg border border-red-500/50 bg-red-500/5 p-2 text-sm text-red-300">{error}</p>}

            <div className="flex flex-wrap gap-2">
              {(video.status === "revision" || video.status === "rechazado") && (
                <button onClick={aprobar} disabled={!!busy || !video.persona_id || !titulo.trim()} title={!titulo.trim() ? "Ponle un título antes de aprobarlo" : undefined} className="btn-primary">
                  {busy === "aprobar" ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />} Aprobar y enviar a la granja
                </button>
              )}
              {video.status === "revision" && (
                <button onClick={rechazar} disabled={!!busy} className="btn-ghost text-red-300">
                  {busy === "rechazar" ? <Loader2 size={15} className="animate-spin" /> : <X size={15} />} Desaprobar
                </button>
              )}
              {video.status === "rechazado" && (
                <button onClick={revisar} disabled={!!busy} className="btn-ghost"><RotateCcw size={15} /> Volver a revisión</button>
              )}
              {reenviable && (
                <button onClick={() => accion("aprobar", { accion: "aprobar" })} disabled={!!busy} className="btn-primary">
                  {busy === "aprobar" ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />} Reenviar a la granja
                </button>
              )}
              {cancelable && (
                <button onClick={rechazar} disabled={!!busy} className="btn-ghost text-red-300">
                  {busy === "rechazar" ? <Loader2 size={15} className="animate-spin" /> : <X size={15} />} Cancelar envío y desaprobar
                </button>
              )}
              {editable && cambiado && (
                <button onClick={guardar} disabled={!!busy} className="btn-ghost">{busy === "guardar" ? <Loader2 size={15} className="animate-spin" /> : null} Guardar cambios</button>
              )}
              <button onClick={borrar} disabled={!!busy} aria-label="Borrar video" className="btn-ghost ml-auto text-mute hover:text-red-400"><Trash2 size={15} /></button>
            </div>
            {!video.persona_id && <p className="text-xs text-amber-300">Este video no tiene persona (se borró). Bórralo y súbelo de nuevo para otra persona.</p>}
            {entrega?.purged_at && <p className="text-xs text-mute">La granja ya lo tiene: el archivo se borró de la nube, por eso puede no verse aquí.</p>}
          </div>
        </div>
      </div>
    </div>
  );
}
