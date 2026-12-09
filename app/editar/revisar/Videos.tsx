"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, Clock, Loader2, RefreshCw, Upload, X, XCircle } from "lucide-react";
import { ErrorBox } from "@/app/editar/ToolHeader";
import Vista from "@/app/editar/revisar/Vista";
import { ENTREGA_LABEL, ESTADO_LABEL, MAX_CAPTION, MAX_VIDEO_MB, RED_CRM, VIDEO_MIME, type EstadoVideo } from "@/app/lib/crm-core";
import { crmFetch, fmtFecha, fmtMB, type Cuenta, type Persona, type Video } from "@/app/editar/revisar/tipos";

interface Props { espacio: string; personas: Persona[]; cuentas: Cuenta[]; irAPersonas: () => void }
interface Subida { nombre: string; pct: number; error?: string; listo?: boolean }

type Filtro = EstadoVideo | "todos";
const FILTROS: [Filtro, string][] = [["revision", "En revisión"], ["aprobado", "Aprobados"], ["rechazado", "Desaprobados"], ["todos", "Todos"]];
/** El desktop manda pulso cada ~7 min; si pasan 20 sin señal, la granja probablemente está apagada. */
const DESKTOP_DORMIDO_MS = 20 * 60 * 1000;

/** PUT directo al bucket con la URL firmada (no pasa por Vercel: sin límite de 4,5 MB) y con progreso. */
function subirArchivo(url: string, file: File, onPct: (n: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("Content-Type", file.type);
    xhr.setRequestHeader("x-upsert", "false");
    xhr.upload.onprogress = (e) => e.lengthComputable && onPct(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(xhr.status === 413 ? "El archivo es muy grande para el almacenamiento." : `La subida falló (${xhr.status}).`)));
    xhr.onerror = () => reject(new Error("Se cortó la conexión durante la subida."));
    xhr.send(file);
  });
}

export default function Videos({ espacio, personas, cuentas, irAPersonas }: Props) {
  const [filtro, setFiltro] = useState<Filtro>("revision");
  const [videos, setVideos] = useState<Video[] | null>(null);
  const [desktopVisto, setDesktopVisto] = useState<string | null>(null);
  const [abierto, setAbierto] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [personaId, setPersonaId] = useState("");
  const [elegidas, setElegidas] = useState<string[]>([]);
  const [caption, setCaption] = useState("");
  const [subidas, setSubidas] = useState<Subida[]>([]);
  const [subiendo, setSubiendo] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const cargar = useCallback(async () => {
    try {
      const d = await crmFetch(espacio, `videos${filtro === "todos" ? "" : `?estado=${filtro}`}`);
      setVideos(d.videos ?? []);
      setDesktopVisto(d.desktop_visto ?? null);
    } catch (e) { setError((e as Error).message); setVideos([]); }
  }, [espacio, filtro]);

  useEffect(() => { cargar(); }, [cargar]);
  // Refresca el estado de los envíos (la granja los recoge cada ~7 min) mientras la página está abierta.
  useEffect(() => {
    const t = setInterval(() => { if (document.visibilityState === "visible" && !abierto) cargar(); }, 60_000);
    return () => clearInterval(t);
  }, [cargar, abierto]);

  useEffect(() => {
    if (!personaId && personas.length) setPersonaId(personas[0].id);
  }, [personas, personaId]);
  const deLaPersona = cuentas.filter((c) => c.persona_id === personaId);
  useEffect(() => { setElegidas(cuentas.filter((c) => c.persona_id === personaId).map((c) => c.id)); }, [personaId, cuentas]);

  const subir = async (files: FileList | null) => {
    if (!files?.length || !personaId || subiendo) return;
    const lista = Array.from(files).slice(0, 20);
    setSubiendo(true); setError(null);
    setSubidas(lista.map((f) => ({ nombre: f.name, pct: 0 })));
    const marcar = (i: number, p: Partial<Subida>) => setSubidas((s) => s.map((x, j) => (j === i ? { ...x, ...p } : x)));
    for (let i = 0; i < lista.length; i++) {
      const f = lista[i];
      try {
        if (!(VIDEO_MIME as readonly string[]).includes(f.type)) throw new Error("Formato no válido (MP4, MOV, M4V o WebM).");
        if (f.size > MAX_VIDEO_MB * 1024 * 1024) throw new Error(`Pesa más de ${MAX_VIDEO_MB} MB.`);
        const d = await crmFetch(espacio, "videos", {
          method: "POST",
          json: { persona_id: personaId, account_ids: elegidas, titulo: f.name.replace(/\.[^.]+$/, "").slice(0, 120), caption, content_type: f.type, bytes: f.size },
        });
        await subirArchivo(d.subida.url, f, (pct) => marcar(i, { pct }));
        await crmFetch(espacio, `videos/${d.video.id}`, { method: "PATCH", json: { accion: "subido" } });
        marcar(i, { pct: 100, listo: true });
      } catch (e) {
        marcar(i, { error: (e as Error).message });
      }
    }
    setSubiendo(false);
    if (inputRef.current) inputRef.current.value = "";
    setFiltro("revision");
    cargar();
  };

  const dormido = !desktopVisto || Date.now() - new Date(desktopVisto).getTime() > DESKTOP_DORMIDO_MS;
  const video = videos?.find((v) => v.id === abierto) ?? null;
  const nombrePersona = (id: string | null) => personas.find((p) => p.id === id)?.name ?? "Sin persona";

  if (!personas.length) {
    return (
      <div className="card p-6 text-sm">
        <p className="font-semibold">Primero crea una persona</p>
        <p className="mt-1 text-mute">Cada video va a una persona (con sus cuentas de TikTok, Instagram, Facebook y YouTube Shorts).</p>
        <button onClick={irAPersonas} className="btn-primary mt-4">Crear persona</button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="card space-y-4 p-5">
        <h2 className="font-semibold">Subir videos</h2>
        <div className="grid gap-4 md:grid-cols-2">
          <label className="text-xs text-mute">
            Persona
            <select value={personaId} onChange={(e) => setPersonaId(e.target.value)} disabled={subiendo} className="input mt-1 text-sm">
              {personas.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {deLaPersona.length ? deLaPersona.map((c) => {
                const on = elegidas.includes(c.id);
                return (
                  <button key={c.id} type="button" disabled={subiendo} onClick={() => setElegidas(on ? elegidas.filter((x) => x !== c.id) : [...elegidas, c.id])} className={`chip ${on ? "chip-on" : ""}`}>
                    @{c.handle} · {RED_CRM[c.network]}
                  </button>
                );
              }) : (
                <span>Esta persona aún no tiene cuentas. <button type="button" onClick={irAPersonas} className="text-brand-2 hover:underline">Agregar cuentas</button></span>
              )}
            </div>
          </label>
          <label className="text-xs text-mute">
            Caption (se puede cambiar después en la revisión)
            <textarea value={caption} onChange={(e) => setCaption(e.target.value)} disabled={subiendo} maxLength={MAX_CAPTION} rows={4} placeholder="Texto + #hashtags" className="input mt-1 text-sm" />
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <input ref={inputRef} type="file" accept={VIDEO_MIME.join(",")} multiple className="hidden" onChange={(e) => subir(e.target.files)} />
          <button onClick={() => inputRef.current?.click()} disabled={subiendo || !personaId} className="btn-primary">
            {subiendo ? <Loader2 size={15} className="animate-spin" /> : <Upload size={15} />} Elegir videos
          </button>
          <span className="text-xs text-mute">Hasta 20 a la vez · máx. {MAX_VIDEO_MB} MB cada uno · verticales 9:16 se ven mejor</span>
        </div>
        {subidas.length > 0 && (
          <ul className="space-y-1.5 text-xs">
            {subidas.map((s, i) => (
              <li key={i} className="flex items-center gap-2">
                {s.error ? <XCircle size={14} className="text-red-400" /> : s.listo ? <CheckCircle2 size={14} className="text-emerald-400" /> : <Loader2 size={14} className="animate-spin text-mute" />}
                <span className="w-48 truncate">{s.nombre}</span>
                {s.error ? <span className="text-red-300">{s.error}</span> : (
                  <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-panel-2"><span className="block h-full bg-brand-2 transition-all" style={{ width: `${s.pct}%` }} /></span>
                )}
              </li>
            ))}
            {!subiendo && <li><button onClick={() => setSubidas([])} className="text-mute hover:text-ink"><X size={12} className="mr-1 inline" />Limpiar</button></li>}
          </ul>
        )}
      </div>

      {error && <ErrorBox msg={error} onClose={() => setError(null)} />}

      {dormido && (
        <div className="card flex items-start gap-3 border-amber-400/40 bg-amber-400/5 p-4 text-sm text-amber-200">
          <AlertTriangle size={17} className="mt-0.5 shrink-0" />
          <span>
            {desktopVisto ? `TrustFarm Desktop de la granja no da señal desde ${fmtFecha(desktopVisto)}.` : "Aún no vemos TrustFarm Desktop conectado a esta granja."}{" "}
            Lo aprobado queda esperando (hasta 7 días) y se descarga apenas la granja abra el desktop con la sesión del dueño.
          </span>
        </div>
      )}

      <div className="card p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {FILTROS.map(([k, label]) => (
              <button key={k} onClick={() => setFiltro(k)} className={`chip ${filtro === k ? "chip-on" : ""}`}>{label}</button>
            ))}
          </div>
          <button onClick={cargar} aria-label="Actualizar" className="p-1.5 text-mute hover:text-ink"><RefreshCw size={15} /></button>
        </div>

        {videos === null ? (
          <p className="text-sm text-mute"><Loader2 size={14} className="mr-2 inline animate-spin" />Cargando…</p>
        ) : !videos.length ? (
          <p className="text-sm text-mute">{filtro === "revision" ? "No hay videos esperando revisión." : "No hay videos aquí."}</p>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {videos.map((v) => (
              <button key={v.id} onClick={() => setAbierto(v.id)} className="group overflow-hidden rounded-xl border border-line bg-panel-2 text-left transition hover:border-brand-2">
                <div className="relative aspect-[9/16] bg-black">
                  {v.url ? <video src={`${v.url}#t=0.5`} preload="metadata" muted playsInline className="h-full w-full object-cover" /> : <div className="grid h-full place-items-center text-xs text-mute">Sin vista</div>}
                  <Insignia v={v} />
                </div>
                <div className="space-y-0.5 p-2.5 text-xs">
                  <p className="truncate font-semibold text-ink">{v.titulo || "Sin título"}</p>
                  <p className="truncate text-mute">{nombrePersona(v.persona_id)} · {fmtFecha(v.created_at)}</p>
                  {v.bytes ? <p className="text-mute">{fmtMB(v.bytes)}</p> : null}
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {video && (
        <Vista espacio={espacio} video={video} personas={personas} cuentas={cuentas} onClose={() => setAbierto(null)} onCambio={cargar} />
      )}
    </div>
  );
}

function Insignia({ v }: { v: Video }) {
  const base = "absolute left-2 top-2 flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-semibold backdrop-blur";
  if (v.status === "aprobado") {
    const e = v.entrega?.status;
    const ok = e === "delivered";
    const mal = e === "expired" || e === "failed";
    return (
      <span className={`${base} ${ok ? "bg-emerald-500/80 text-white" : mal ? "bg-red-500/80 text-white" : "bg-sky-500/80 text-white"}`}>
        {ok ? <CheckCircle2 size={11} /> : mal ? <AlertTriangle size={11} /> : <Clock size={11} />} {e ? ENTREGA_LABEL[e] : "Aprobado"}
      </span>
    );
  }
  if (v.status === "rechazado") return <span className={`${base} bg-red-500/80 text-white`}><XCircle size={11} /> {ESTADO_LABEL.rechazado}</span>;
  return <span className={`${base} bg-black/60 text-white`}><Clock size={11} /> {ESTADO_LABEL[v.status]}</span>;
}
