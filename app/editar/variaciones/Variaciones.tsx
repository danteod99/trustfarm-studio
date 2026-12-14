"use client";

// Variaciones únicas (en la nube / VPS): sube 1 o varios videos directo al servidor FFmpeg nativo,
// que genera N versiones únicas (color, brillo, contraste, saturación, gamma, tono, volumen, zoom,
// velocidad, logo, subtítulos IA y pantalla real) en segundo plano. Puedes cambiar de editor o cerrar
// la pestaña sin que se corte el trabajo.

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, CheckCircle2, Cloud, Copy, Download, ImagePlus, Loader2, RefreshCw, Trash2, X } from "lucide-react";
import { mostrarResultados } from "@/app/editar/mostrarResultados";
import ToolHeader, { ErrorBox } from "@/app/editar/ToolHeader";
import VideoPicker from "@/app/editar/VideoPicker";
import EnviarAGranja, { blobDeUrl } from "@/app/editar/EnviarAGranja";
import { useEditar } from "@/app/editar/EditarContexto";
import { useCuenta, usePreconfig } from "@/app/editar/CuentaContexto";
import { GuardarPreconfig } from "@/app/editar/BarraCuenta";
import PantallaReal from "@/app/editar/variaciones/PantallaReal";
import Telefono from "@/app/editar/revisar/Telefono";
import { cargarPlantillas, fmtMB, LOGO_POSITIONS, type LogoPos } from "@/app/lib/video";
import { validarPantalla, type FiltroDispositivo, type Plantilla } from "@/app/lib/pantalla-real";
import {
  calcularCobroVariaciones,
  MAX_VARIACIONES_NUBE,
  porcentajeVariaciones,
  type VariacionItemResultado,
  type VariacionesResultado,
} from "@/app/lib/variaciones-nube";

const MAX_FILE_MB = 500;
const MAX_LOGO_KB = 500;

interface VariacionItemUI extends VariacionItemResultado {
  url: string;
}

interface VariacionJob {
  id: string;
  created_at: string;
  finished_at: string | null;
  nombre: string;
  status: string;
  progress: string | null;
  error: string | null;
  expired: boolean;
  options: {
    numVars?: number;
    subsOn?: boolean;
    pantallaOn?: boolean;
    pantalla?: string;
    cobro?: { creditos: number; reembolsado?: boolean };
  };
  result: (Omit<VariacionesResultado, "items"> & { items: VariacionItemUI[] }) | null;
}

const fmtDate = (iso: string) =>
  new Date(iso).toLocaleString("es-PE", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("No se pudo leer el logo."));
    reader.readAsDataURL(file);
  });
}

function leerDuracion(file: File): Promise<number | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const v = document.createElement("video");
    const fin = (d: number | null) => { URL.revokeObjectURL(url); resolve(d); };
    v.preload = "metadata";
    v.onloadedmetadata = () => fin(Number.isFinite(v.duration) && v.duration > 0 ? v.duration : null);
    v.onerror = () => fin(null);
    setTimeout(() => fin(null), 6000);
    v.src = url;
  });
}

function uploadDirect(url: string, token: string, file: File, onPct: (pct: number) => void, xhrRef: React.MutableRefObject<XMLHttpRequest | null>): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhrRef.current = xhr;
    xhr.open("PUT", url);
    xhr.setRequestHeader("x-upload-token", token);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && e.total > 0) onPct(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onload = () => {
      xhrRef.current = null;
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve();
      } else {
        let msg = `Error al subir (${xhr.status})`;
        try {
          const j = JSON.parse(xhr.responseText);
          if (j.detail || j.error) msg = j.detail || j.error;
        } catch { /* noop */ }
        reject(new Error(msg));
      }
    };
    xhr.onerror = () => { xhrRef.current = null; reject(new Error("No se pudo conectar con el servidor de video.")); };
    xhr.onabort = () => { xhrRef.current = null; reject(new Error("Subida cancelada.")); };
    xhr.send(file);
  });
}

export default function Variaciones({ subsCost, renderCost }: { subsCost: number; renderCost: number }) {
  const router = useRouter();
  const [files, setFiles] = useState<File[]>([]);
  const [numVars, setNumVars] = useState(5);
  const [logo, setLogo] = useState<File | null>(null);
  const [logoPos, setLogoPos] = useState<LogoPos>("tr");
  const [subsOn, setSubsOn] = useState(false);
  const [pantallaOn, setPantallaOn] = useState(false);
  const [pantalla, setPantalla] = useState<FiltroDispositivo>("cualquiera");
  const [plantillas, setPlantillas] = useState<Plantilla[] | null>(null);

  const [jobs, setJobs] = useState<VariacionJob[]>([]);
  const [activo, setActivo] = useState(true);
  const [esPro, setEsPro] = useState(false);
  const [esAdmin, setEsAdmin] = useState(false);
  const [limite, setLimite] = useState<number | null>(5);
  const [loadingJobs, setLoadingJobs] = useState(true);

  const [uploading, setUploading] = useState(false);
  const [uploadLabel, setUploadLabel] = useState("");
  const [uploadPct, setUploadPct] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [aprobadasMap, setAprobadasMap] = useState<Record<string, boolean>>({});
  const [ocultasMap, setOcultasMap] = useState<Record<string, boolean>>({});
  const logoRef = useRef<HTMLInputElement>(null);
  const xhrRef = useRef<XMLHttpRequest | null>(null);

  const cargarJobs = useCallback(async () => {
    try {
      const r = await fetch("/api/editar/variaciones");
      if (r.ok) {
        const d = await r.json();
        setJobs(Array.isArray(d.jobs) ? d.jobs : []);
        setActivo(!!d.activo);
        setEsPro(!!d.esPro);
        setEsAdmin(!!d.esAdmin);
        setLimite(typeof d.limite === "number" ? d.limite : null);
      }
    } finally {
      setLoadingJobs(false);
    }
  }, []);

  useEffect(() => { cargarJobs(); }, [cargarJobs]);

  const hayActivos = jobs.some((j) => ["subiendo", "pendiente", "procesando"].includes(j.status));
  useEffect(() => {
    if (!hayActivos) return;
    const t = setInterval(cargarJobs, 4000);
    return () => clearInterval(t);
  }, [hayActivos, cargarJobs]);

  useEffect(() => {
    if (pantallaOn && plantillas === null) cargarPlantillas().then(setPlantillas);
  }, [pantallaOn, plantillas]);

  const addFiles = (incoming: File[]) => {
    setError(null);
    setFiles((prev) => {
      const names = new Set(prev.map((f) => f.name));
      return [...prev, ...incoming.filter((f) => !names.has(f.name))];
    });
  };

  // Videos subidos en Editar → «Subir video»: se cargan solos al abrir la herramienta.
  const { tomar } = useEditar();
  useEffect(() => {
    const f = tomar();
    if (f.length) addFiles(f);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Cuenta elegida arriba: carga sus opciones guardadas (o subtítulos según su plantilla).
  const { cuenta, plantilla: pCuenta } = useCuenta();
  usePreconfig("variaciones", (g, p) => {
    if (!g) { setSubsOn(p.subtitulos.activo); return; }
    if (typeof g.numVars === "number") setNumVars(Math.max(1, Math.min(MAX_VARIACIONES_NUBE, Math.round(g.numVars))));
    if (typeof g.subsOn === "boolean") setSubsOn(g.subsOn);
    if (typeof g.logoPos === "string" && g.logoPos in LOGO_POSITIONS) setLogoPos(g.logoPos as LogoPos);
    if (typeof g.pantallaOn === "boolean") setPantallaOn(g.pantallaOn);
    if (typeof g.pantalla === "string") setPantalla(g.pantalla as FiltroDispositivo);
  });

  const costPerVideo = calcularCobroVariaciones({
    esAdmin,
    esPro,
    subsOn,
    precioRender: renderCost,
    precioSubs: subsCost,
  });
  const totalCost = costPerVideo * files.length;
  const totalVars = files.length * numVars;

  const run = async () => {
    if (!files.length || uploading) return;
    const val = validarPantalla(pantallaOn, plantillas ?? [], pantalla);
    if (!val.ok) { setError(val.error); return; }

    let logo_b64: string | undefined;
    if (logo) {
      if (logo.size > MAX_LOGO_KB * 1024) {
        setError(`El logo no puede pesar más de ${MAX_LOGO_KB} KB.`);
        return;
      }
      logo_b64 = await fileToDataUrl(logo);
    }

    setUploading(true);
    setError(null);
    let encolados = 0;
    try {
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        setUploadPct(0);
        setUploadLabel(`Subiendo "${file.name}" (${i + 1}/${files.length})…`);
        const ext = file.name.split(".").pop()?.toLowerCase() || "mp4";
        const duracion_seg = await leerDuracion(file);
        const plantillaPayload = cuenta && pCuenta ? {
          look: pCuenta.look,
          zoom: pCuenta.zoom,
          velocidad: pCuenta.velocidad,
          subtitulos: pCuenta.subtitulos,
          marca: pCuenta.marca,
          handle: cuenta.handle,
          network: cuenta.network,
        } : null;

        const res = await fetch("/api/editar/variaciones", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            nombre: file.name,
            ext,
            numVars,
            subsOn,
            pantallaOn,
            pantalla,
            logoPos,
            ...(logo_b64 ? { logo_b64 } : {}),
            ...(plantillaPayload ? { plantilla: plantillaPayload } : {}),
            ...(duracion_seg ? { duracion_seg } : {}),
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setError(data.error || "No se pudo crear el trabajo.");
          break;
        }
        try {
          await uploadDirect(data.uploadUrl, data.uploadToken, file, setUploadPct, xhrRef);
          encolados++;
        } catch (upErr) {
          // Si falló la subida, borramos el job en estado `subiendo` para reembolsar de inmediato.
          await fetch(`/api/editar/variaciones/${data.job.id}`, { method: "DELETE" }).catch(() => {});
          throw upErr;
        }
      }
      if (encolados > 0) {
        setFiles([]);
        await cargarJobs();
        window.dispatchEvent(new Event("trustfarm:trabajos-actualizados"));
        router.refresh();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error subiendo el video.");
    } finally {
      setUploading(false);
      setUploadLabel("");
      setUploadPct(0);
    }
  };

  const deleteJob = async (id: string) => {
    const res = await fetch(`/api/editar/variaciones/${id}`, { method: "DELETE" });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      setError(d.error || "No se pudo eliminar el lote.");
      return;
    }
    setJobs((prev) => prev.filter((j) => j.id !== id));
    window.dispatchEvent(new Event("trustfarm:trabajos-actualizados"));
    router.refresh();
  };

  const downloadJobAll = (items: VariacionItemUI[]) => {
    items.filter((i) => i.url).forEach((it, idx) => {
      setTimeout(() => {
        const a = document.createElement("a");
        a.href = it.url;
        a.download = it.name;
        a.target = "_blank";
        a.rel = "noreferrer";
        document.body.appendChild(a);
        a.click();
        a.remove();
      }, idx * 250);
    });
  };

  const itemKey = (jobId: string, name: string) => `${jobId}:${name}`;
  const jobsConResultados = jobs.filter((j) => !j.expired && (j.result?.items?.length || 0) > 0);
  const jobsEnCola = jobs.filter((j) => ["subiendo", "pendiente", "procesando"].includes(j.status));

  return (
    <div className="mx-auto max-w-4xl px-4 py-8">
      <ToolHeader
        icon={<Copy size={20} />}
        title="Variaciones únicas"
        subtitle="Procesamiento en la nube (VPS): genera varias versiones distintas de cada video (color, brillo, contraste, tono, volumen, zoom, subtítulos y pantalla real) en segundo plano. Puedes cambiar de editor o cerrar la pestaña sin que se corte."
      />

      {!activo && !loadingJobs && (
        <div className="mb-5 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-amber-200">
          El servidor de video en la nube (`TRUSTCLIP_ORIGIN`) todavía no está conectado. Configura el VPS y la variable de entorno en Vercel para activar las variaciones en segundo plano.
        </div>
      )}

      {jobsEnCola.length > 0 && (
        <div className="card mb-5 border-cyan-500/35 bg-cyan-500/5 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="flex items-center gap-2 text-sm font-semibold text-cyan-200">
              <Cloud size={16} className="text-cyan-400" />
              Procesando {jobsEnCola.length} {jobsEnCola.length === 1 ? "lote" : "lotes"} en segundo plano
            </p>
            <span className="text-xs text-cyan-300/80">Puedes cambiar de editor o cerrar esta pestaña sin perder el progreso</span>
          </div>
          <div className="mt-3 space-y-2.5">
            {jobsEnCola.map((j) => {
              const pct = porcentajeVariaciones(j);
              return (
                <div key={j.id} className="rounded-lg border border-line bg-panel/70 p-3">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="truncate font-semibold text-ink">{j.nombre}</span>
                    <span className="flex shrink-0 items-center gap-1.5 text-cyan-300">
                      <Loader2 size={12} className="animate-spin" />
                      {j.progress || (j.status === "pendiente" ? "En cola…" : "Procesando…")} ({pct}%)
                    </span>
                  </div>
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-panel-2">
                    <div className="h-full bg-gradient-to-r from-brand to-brand-2 transition-all duration-500" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Vistas previas arriba (PR #44): aparecen conforme el VPS va terminando cada variación */}
      {jobsConResultados.length > 0 && (
        <div ref={mostrarResultados} className="mb-6 space-y-5 scroll-mt-24">
          {jobsConResultados.map((job) => {
            const visibleItems = (job.result?.items || []).filter((it) => !ocultasMap[itemKey(job.id, it.name)]);
            if (!visibleItems.length) return null;
            const aprobadas = visibleItems.filter((it) => aprobadasMap[itemKey(job.id, it.name)] && it.url);
            const paraEnviar = (aprobadas.length ? aprobadas : visibleItems.filter((i) => i.url)).map((i) => ({
              nombre: i.name,
              obtener: () => blobDeUrl(i.url),
            }));
            const enCurso = job.status === "procesando";
            return (
              <div key={job.id} className="card p-5">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="flex items-center gap-2 font-semibold">
                      {enCurso ? (
                        <Loader2 size={17} className="animate-spin text-brand-2" />
                      ) : (
                        <CheckCircle2 size={17} className="text-emerald-400" />
                      )}
                      {job.nombre} · {visibleItems.length}/{job.result?.total ?? job.options?.numVars ?? visibleItems.length} listas
                    </p>
                    <p className="mt-0.5 text-xs text-mute">
                      {fmtDate(job.created_at)}
                      {job.result?.subs_status === "embebidos" && " · ya traía subtítulos"}
                      {job.result?.warning && <span className="text-amber-300"> · {job.result.warning}</span>}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button onClick={() => downloadJobAll(visibleItems)} className="btn-ghost !py-2 text-xs">
                      <Download size={14} /> Descargar todas
                    </button>
                    {paraEnviar.length > 0 && (
                      <EnviarAGranja
                        className="!py-2 text-xs"
                        etiqueta={aprobadas.length ? `Enviar ${aprobadas.length} aprobada${aprobadas.length === 1 ? "" : "s"}` : "Enviar todas a la granja"}
                        videos={paraEnviar}
                      />
                    )}
                    {!enCurso && (
                      <button onClick={() => deleteJob(job.id)} className="btn-ghost !py-2 text-xs hover:text-red-400">
                        <Trash2 size={14} /> Borrar lote
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                  {visibleItems.map((it) => {
                    const key = itemKey(job.id, it.name);
                    const aprobada = !!aprobadasMap[key];
                    return (
                      <div key={it.name} className={`flex flex-col overflow-hidden rounded-2xl border bg-panel-2 p-2 ${aprobada ? "border-emerald-500 ring-1 ring-emerald-500" : "border-line"}`}>
                        {it.url ? (
                          <Telefono red={cuenta?.network ?? "tiktok"} src={it.url} handle={cuenta?.handle ?? "tu.cuenta"} caption="" zonas={false} />
                        ) : (
                          <div className="grid aspect-[9/16] w-full place-items-center bg-black/40 p-3 text-center text-[11px] text-mute">
                            Enlace vencido (48 h)
                          </div>
                        )}
                        <div className="flex items-center justify-between gap-2 p-2.5">
                          <span className="flex flex-col">
                            <span className="text-xs font-semibold">Versión {it.index}</span>
                            <span className="text-[11px] text-mute">{fmtMB(it.size_bytes || 0)}</span>
                          </span>
                          <span className="flex items-center gap-1.5">
                            <button
                              onClick={() => setAprobadasMap((m) => ({ ...m, [key]: !m[key] }))}
                              title={aprobada ? "Quitar aprobación" : "Aprobar"}
                              aria-label="Aprobar"
                              className={`grid h-8 w-8 place-items-center rounded-full border transition ${aprobada ? "border-emerald-500 bg-emerald-500 text-black" : "border-emerald-500/60 text-emerald-400 hover:bg-emerald-500/15"}`}
                            >
                              <Check size={16} strokeWidth={3} />
                            </button>
                            <button
                              onClick={() => setOcultasMap((m) => ({ ...m, [key]: true }))}
                              title="Descartar de la vista"
                              aria-label="Eliminar"
                              className="grid h-8 w-8 place-items-center rounded-full border border-red-500/60 text-red-400 transition hover:bg-red-500/15"
                            >
                              <X size={16} strokeWidth={3} />
                            </button>
                            {it.url && (
                              <a href={it.url} download={it.name} target="_blank" rel="noreferrer" title="Descargar esta versión"
                                className="grid h-8 w-8 place-items-center rounded-full border border-line text-mute hover:text-ink">
                                <Download size={14} />
                              </a>
                            )}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <VideoPicker
        multiple
        maxMB={MAX_FILE_MB}
        disabled={uploading || !activo}
        onFiles={addFiles}
        onError={setError}
        title="Arrastra tus videos aquí o haz clic para elegirlos"
        hint={`MP4, MOV o WebM · máx. ${MAX_FILE_MB} MB por video · se procesan en segundo plano en la nube`}
      />

      {files.length > 0 && (
        <div className="card mt-4 space-y-5 p-5">
          <ul className="divide-y divide-line">
            {files.map((f) => (
              <li key={f.name} className="flex items-center justify-between gap-3 py-2 text-sm">
                <span className="truncate">{f.name}</span>
                <span className="flex shrink-0 items-center gap-3 text-xs text-mute">
                  {fmtMB(f.size)}
                  {!uploading && (
                    <button onClick={() => setFiles((p) => p.filter((x) => x.name !== f.name))} aria-label="Quitar" className="hover:text-red-400">
                      <X size={15} />
                    </button>
                  )}
                </span>
              </li>
            ))}
          </ul>

          <div>
            <label className="eyebrow">
              Variaciones por video: <span className="text-brand-2">{numVars}</span>
            </label>
            <div className="mt-2 flex items-center gap-3">
              <input type="range" min={1} max={MAX_VARIACIONES_NUBE} value={numVars} disabled={uploading}
                onChange={(e) => setNumVars(parseInt(e.target.value))} className="w-full max-w-xs accent-cyan-400" />
              <input type="number" min={1} max={MAX_VARIACIONES_NUBE} value={numVars} disabled={uploading}
                onChange={(e) => setNumVars(Math.max(1, Math.min(MAX_VARIACIONES_NUBE, parseInt(e.target.value) || 1)))}
                className="input !w-20 text-center" />
            </div>
            <p className="mt-1 text-xs text-mute">
              Cada versión sale con huella distinta (color, contraste, zoom, velocidad y audio). Se guardan 48 h en la nube.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 border-t border-line pt-4">
            <input ref={logoRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden"
              onChange={(e) => { const f = e.target.files?.[0]; if (f) setLogo(f); e.target.value = ""; }} />
            {!logo ? (
              <button onClick={() => logoRef.current?.click()} disabled={uploading} className="btn-ghost !py-2 text-xs">
                <ImagePlus size={14} className="text-brand-2" /> Poner marca de agua (opcional)
              </button>
            ) : (
              <>
                <span className="max-w-[220px] truncate text-sm text-emerald-400">✓ {logo.name}</span>
                {!uploading && <button onClick={() => setLogo(null)} className="text-mute hover:text-red-400" aria-label="Quitar logo"><X size={14} /></button>}
                <div className="flex flex-wrap gap-1.5">
                  {(Object.keys(LOGO_POSITIONS) as LogoPos[]).map((k) => (
                    <button key={k} onClick={() => setLogoPos(k)} disabled={uploading} className={`chip ${logoPos === k ? "chip-on" : ""}`}>
                      {LOGO_POSITIONS[k].label}
                    </button>
                  ))}
                </div>
              </>
            )}
            <span className="text-xs text-mute">PNG transparente recomendado (máx. {MAX_LOGO_KB} KB)</span>
          </div>

          <PantallaReal on={pantallaOn} filtro={pantalla} plantillas={plantillas} disabled={uploading}
            onOn={setPantallaOn} onFiltro={setPantalla} />

          <label className="flex cursor-pointer items-start gap-3 border-t border-line pt-4">
            <input type="checkbox" checked={subsOn} disabled={uploading} onChange={(e) => setSubsOn(e.target.checked)} className="mt-1 h-4 w-4 accent-cyan-400" />
            <span>
              <span className={`text-sm font-semibold ${subsOn ? "text-brand-2" : ""}`}>Subtítulos automáticos (IA)</span>
              <span className="block text-xs text-mute">
                Transcribe el audio con Whisper y quema subtítulos estilo TikTok en cada variación. Cuesta {subsCost} créditos por video (no por variación).
              </span>
            </span>
          </label>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
            <div className="flex flex-wrap items-center gap-3 text-xs text-mute">
              <span className="inline-flex items-center gap-1.5 text-cyan-300">
                <Cloud size={14} />
                {esAdmin
                  ? "Admin · gratis y sin tope"
                  : esPro
                    ? `Incluido en Pro (tope ${limite ?? 20}/día)${subsOn ? ` · IA ${totalCost} cr.` : " · 0 cr."}`
                    : `${totalCost} créditos (${renderCost} cr./video en VPS${subsOn ? ` + ${subsCost} cr. IA` : ""} · tope ${limite ?? 5}/día)`}
              </span>
              <GuardarPreconfig herramienta="variaciones" valores={{ numVars, subsOn, logoPos, pantallaOn, pantalla }} />
            </div>

            <div className="flex items-center gap-2">
              {uploading && (
                <button onClick={() => xhrRef.current?.abort()} className="btn-ghost !py-2.5 text-xs">
                  Cancelar subida
                </button>
              )}
              <button onClick={run} disabled={uploading || !activo} className="btn-primary">
                {uploading ? (
                  <>
                    <Loader2 size={16} className="animate-spin" /> {uploadLabel} ({uploadPct}%)
                  </>
                ) : (
                  <>
                    <Copy size={16} /> Generar {totalVars} variaci{totalVars === 1 ? "ón" : "ones"} en la nube
                  </>
                )}
              </button>
            </div>
          </div>

          {uploading && (
            <div className="h-2 overflow-hidden rounded-full bg-panel-2">
              <div className="h-full bg-gradient-to-r from-brand to-brand-2 transition-all duration-200" style={{ width: `${uploadPct}%` }} />
            </div>
          )}
        </div>
      )}

      {error && <div className="mt-4"><ErrorBox msg={error} /></div>}

      {/* Errores o lotes vencidos recientes */}
      {jobs.some((j) => j.status === "error" || j.expired) && (
        <div className="card mt-6 p-4">
          <div className="mb-2 flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wider text-mute">Historial reciente (errores / vencidos)</p>
            <button onClick={cargarJobs} className="btn-ghost !py-1 text-xs"><RefreshCw size={12} /> Actualizar</button>
          </div>
          <ul className="divide-y divide-line text-xs">
            {jobs.filter((j) => j.status === "error" || j.expired).map((j) => (
              <li key={j.id} className="flex items-center justify-between gap-3 py-2">
                <div className="min-w-0">
                  <span className="font-medium text-ink">{j.nombre}</span>
                  <span className="ml-2 text-mute">{fmtDate(j.created_at)}</span>
                  {j.status === "error" && (
                    <p className="truncate text-red-400">
                      {j.error || "Error procesando"}
                      {j.options?.cobro?.reembolsado ? " · créditos devueltos" : ""}
                    </p>
                  )}
                  {j.expired && <p className="text-mute">Archivos borrados tras 48 h</p>}
                </div>
                <button onClick={() => deleteJob(j.id)} className="text-mute hover:text-red-400" aria-label="Eliminar">
                  <Trash2 size={14} />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
