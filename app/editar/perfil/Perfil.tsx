"use client";

// TikTok e Instagram:
//  1) Pegar un link individual de TikTok o Instagram (Reel/post) para bajar el MP4 sin marca de agua
//     y/o usarlo como referencia en el Director IA.
//  2) Pegar un @usuario de perfil público de TikTok o Instagram para bajar hasta 10 videos (con
//     variación opcional Pantalla real / Marco). No publica nada.

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Reproductor from "@/app/components/Reproductor";
import { CheckCircle2, Download, FolderDown, Link2, Loader2, RefreshCw, Scissors, Sparkles, Trash2, UserRound } from "lucide-react";
import Bucles from "@/app/editar/Bucles";
import { usePreconfig } from "@/app/editar/CuentaContexto";
import { GuardarPreconfig } from "@/app/editar/BarraCuenta";
import { useEditar } from "@/app/editar/EditarContexto";
import EnviarAGranja, { blobDeUrl } from "@/app/editar/EnviarAGranja";
import ToolHeader, { ErrorBox } from "@/app/editar/ToolHeader";
import type { JobResult } from "@/app/lib/clips";
import { parsearUrlSocial, type RedSocial } from "@/app/lib/descarga-social";
import SelectorVariacion, { SelectorVersiones, cuerpoVariacion, type SeleccionVariacion } from "@/app/editar/SelectorVariacion";
import { detectarRedPerfil, limpiarUsuario, PERFIL_MAX_VIDEOS, textoPuesto, textoSeleccion } from "@/app/lib/perfil";
import SelectorOrden, { cuerpoOrden, type SeleccionOrden } from "@/app/editar/SelectorOrden";
import { etiquetaPlantilla, textoVariacion } from "@/app/lib/variacion";
import { buildZip } from "@/app/granja/zip";

interface Job {
  id: string;
  created_at: string;
  finished_at: string | null;
  nombre: string;
  status: string;
  progress: string | null;
  error: string | null;
  result: JobResult | null;
  expired: boolean;
  options: {
    tipo?: "perfil" | "descargar";
    red?: RedSocial;
    url?: string;
    handle?: string;
    variacion?: string | null;
    estilo?: string | null;
    pantalla?: string | null;
    versiones?: number;
    max_videos?: number;
    orden?: string;
    saltar?: number;
    cobro?: { creditos: number; reembolsado?: boolean };
  };
}
type Urls = Record<number, { video: string; srt: string | null }>;

const STATUS: Record<string, { label: string; cls: string }> = {
  pendiente: { label: "En cola", cls: "text-amber-300" },
  procesando: { label: "Procesando…", cls: "text-brand-2" },
  listo: { label: "Listo", cls: "text-emerald-400" },
  error: { label: "Error", cls: "text-red-400" },
};
const fmtDate = (iso: string) =>
  new Date(iso).toLocaleString("es-PE", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
const slug = (t: string) =>
  t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 50) || "video";

type DirHandle = {
  getDirectoryHandle(name: string, o?: { create: boolean }): Promise<DirHandle>;
  getFileHandle(
    name: string,
    o?: { create: boolean }
  ): Promise<{ createWritable(): Promise<{ write(d: Blob): Promise<void>; close(): Promise<void> }> }>;
};
const puedeElegirCarpeta = () => typeof window !== "undefined" && "showDirectoryPicker" in window;

interface Props {
  precio: number;
  precioVariacion: number;
  limite: number;
  precioLink: number;
  precioLinkVariacion: number;
  limiteLink: number;
}

export default function Perfil({ precio, precioVariacion, limite, precioLink, precioLinkVariacion, limiteLink }: Props) {
  const router = useRouter();
  const { dejar } = useEditar();
  const [modo, setModo] = useState<"link" | "perfil">("link");
  const [jobs, setJobs] = useState<Job[]>([]);
  const [activo, setActivo] = useState(true);
  const [loading, setLoading] = useState(true);

  // Estado pestaña Link de video
  const [linkInput, setLinkInput] = useState("");
  const [selLink, setSelLink] = useState<SeleccionVariacion>({ variacion: null, pantalla: "mixto", estilo: "mixto" });
  const [versionesLink, setVersionesLink] = useState(1);

  // Estado pestaña Perfil completo
  const [redPerfil, setRedPerfil] = useState<RedSocial>("tiktok");
  const [usuario, setUsuario] = useState("");
  const [seleccion, setSeleccion] = useState<SeleccionOrden>({ orden: "recientes", saltar: 0, cantidad: PERFIL_MAX_VIDEOS });
  const cantidad = seleccion.cantidad;
  const [versiones, setVersiones] = useState(1);
  const [sel, setSel] = useState<SeleccionVariacion>({ variacion: "pantalla_real", pantalla: "mixto", estilo: "mixto" });

  const [enviando, setEnviando] = useState(false);
  const [llevandoEditar, setLlevandoEditar] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [detail, setDetail] = useState<{ job: Job; urls: Urls } | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [bajando, setBajando] = useState<{ job: string; hechos: number; total: number } | null>(null);

  // Cuenta elegida arriba: sus opciones guardadas para Perfil.
  usePreconfig("perfil", (g) => {
    if (!g) return;
    if (typeof g.versiones === "number") setVersiones(Math.max(1, Math.round(g.versiones)));
    if (g.sel && typeof g.sel === "object") setSel((s) => ({ ...s, ...(g.sel as Partial<SeleccionVariacion>) }));
    if (g.seleccion && typeof g.seleccion === "object") setSeleccion((s) => ({ ...s, ...(g.seleccion as Partial<SeleccionOrden>) }));
  });

  const linkParsed = parsearUrlSocial(linkInput);
  const costoLink = selLink.variacion ? precioLinkVariacion : precioLink;

  const handle = limpiarUsuario(usuario);
  const costoPerfil = sel.variacion ? precioVariacion : precio;

  const load = useCallback(async () => {
    try {
      const [rPerfil, rDesc] = await Promise.all([fetch("/api/editar/perfil"), fetch("/api/editar/descargar")]);
      const list: Job[] = [];
      let isActive = false;
      if (rPerfil.ok) {
        const d = await rPerfil.json();
        list.push(...((d.jobs || []) as Job[]));
        isActive = isActive || !!d.activo;
      }
      if (rDesc.ok) {
        const d = await rDesc.json();
        list.push(...((d.jobs || []) as Job[]));
        isActive = isActive || !!d.activo;
      }
      list.sort((a, b) => b.created_at.localeCompare(a.created_at));
      setJobs(list);
      setActivo(isActive);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const t = setInterval(() => {
      if (jobs.some((j) => ["pendiente", "procesando"].includes(j.status))) load();
    }, 5000);
    return () => clearInterval(t);
  }, [jobs, load]);

  const onUsuarioChange = (val: string) => {
    setUsuario(val);
    const det = detectarRedPerfil(val);
    if (det) setRedPerfil(det);
  };

  const enviarLink = async (abrirEnDirector = false) => {
    if (!linkParsed || enviando) return;
    setError(null);
    setEnviando(true);
    try {
      const r = await fetch("/api/editar/descargar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: linkParsed.url,
          versiones: abrirEnDirector ? 1 : versionesLink,
          ...(abrirEnDirector ? { variacion: null } : cuerpoVariacion(selLink)),
        }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "No se pudo crear la descarga.");
      setLinkInput("");
      router.refresh();
      if (abrirEnDirector && d.jobId) {
        router.push(`/estudio/director?ref=${encodeURIComponent(d.jobId)}`);
        return;
      }
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setEnviando(false);
    }
  };

  const enviarPerfil = async () => {
    if (!handle || enviando) return;
    setError(null);
    setEnviando(true);
    try {
      const r = await fetch("/api/editar/perfil", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          red: redPerfil,
          usuario: handle,
          ...(redPerfil === "instagram" ? { max_videos: seleccion.cantidad, saltar: seleccion.saltar } : cuerpoOrden(seleccion)),
          versiones,
          ...cuerpoVariacion(sel),
        }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "No se pudo crear el trabajo.");
      setUsuario("");
      router.refresh();
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setEnviando(false);
    }
  };

  const openDetail = async (id: string) => {
    if (open === id) {
      setOpen(null);
      setDetail(null);
      return;
    }
    setOpen(id);
    setDetailLoading(true);
    setDetail(null);
    try {
      const r = await fetch(`/api/editar/clips/${id}`);
      const d = await r.json();
      if (r.ok) setDetail({ job: d.job, urls: d.urls || {} });
      else setError(d.error || "No se pudo abrir el trabajo.");
    } finally {
      setDetailLoading(false);
    }
  };

  const remove = async (id: string) => {
    const r = await fetch(`/api/editar/clips/${id}`, { method: "DELETE" });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) {
      setError(d.error || "No se pudo borrar.");
      return;
    }
    if (open === id) {
      setOpen(null);
      setDetail(null);
    }
    load();
    router.refresh();
  };

  const llevarAEditar = async (key: string, url: string, titulo: string) => {
    setError(null);
    setLlevandoEditar(key);
    try {
      const blob = await blobDeUrl(url);
      const file = new File([blob], `${slug(titulo)}.mp4`, { type: blob.type || "video/mp4" });
      dejar([file]);
      router.push("/editar");
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo abrir en Editar.");
    } finally {
      setLlevandoEditar(null);
    }
  };

  // Baja todos los videos a una carpeta elegida (Chrome/Edge) o en un ZIP.
  const descargarTodo = async (job: Job, urls: Urls, modoDesc: "carpeta" | "zip") => {
    const clips = job.result?.clips || [];
    const archivos = clips
      .filter((c) => urls[c.index]?.video)
      .map((c) => ({ nombre: `${String(c.index).padStart(2, "0")}-${slug(c.titulo)}.mp4`, url: urls[c.index].video }));
    if (!archivos.length) {
      setError("No hay videos para descargar. Abre el trabajo de nuevo para renovar los enlaces.");
      return;
    }
    setError(null);
    const prefijo = job.options.red === "instagram" ? "instagram" : "tiktok";
    const carpeta = `${prefijo}-${slug(job.options.handle || job.nombre)}${
      job.options.variacion === "marco" ? "-marco" : job.options.variacion ? "-pantalla-real" : ""
    }`;
    try {
      setBajando({ job: job.id, hechos: 0, total: archivos.length });
      if (modoDesc === "carpeta") {
        const raiz = await (
          window as unknown as { showDirectoryPicker(o: { mode: string }): Promise<DirHandle> }
        ).showDirectoryPicker({ mode: "readwrite" });
        let n = 0;
        for (const a of archivos) {
          const r = await fetch(a.url);
          if (!r.ok) throw new Error("Un enlace venció. Abre el trabajo de nuevo y repite.");
          const w = await (await raiz.getFileHandle(a.nombre, { create: true })).createWritable();
          await w.write(await r.blob());
          await w.close();
          setBajando({ job: job.id, hechos: ++n, total: archivos.length });
        }
      } else {
        const entradas: { path: string; data: Blob }[] = [];
        for (const a of archivos) {
          const r = await fetch(a.url);
          if (!r.ok) throw new Error("Un enlace venció. Abre el trabajo de nuevo y repite.");
          entradas.push({ path: `${carpeta}/${a.nombre}`, data: await r.blob() });
          setBajando({ job: job.id, hechos: entradas.length, total: archivos.length });
        }
        const blob = await buildZip(entradas);
        const href = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = href;
        a.download = `${carpeta}.zip`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(href), 60_000);
      }
    } catch (e) {
      if ((e as { name?: string })?.name !== "AbortError") {
        setError(e instanceof Error ? e.message : "No se pudo descargar.");
      }
    } finally {
      setBajando(null);
    }
  };

  const renderVideos = (job: Job, urls: Urls) => {
    const clips = job.result?.clips || [];
    if (!clips.length) return null;
    return (
      <div className="mt-4">
        <p className="mb-3 text-xs text-mute">Los enlaces duran 1 hora: si vencen, vuelve a abrir el trabajo.</p>
        {job.result?.aviso && (
          <p className="mb-3 rounded-lg border border-amber-400/30 bg-amber-400/10 px-3 py-2 text-xs text-amber-200">
            {job.result.aviso}
          </p>
        )}
        {clips.length > 1 && (
          <div className="mb-3 flex flex-wrap items-center gap-2">
            {puedeElegirCarpeta() && (
              <button
                type="button"
                disabled={!!bajando}
                onClick={() => descargarTodo(job, urls, "carpeta")}
                className="btn-primary !px-3 !py-1.5 text-xs"
              >
                <FolderDown size={13} /> Descargar todos (elegir carpeta)
              </button>
            )}
            <button
              type="button"
              disabled={!!bajando}
              onClick={() => descargarTodo(job, urls, "zip")}
              className={`${puedeElegirCarpeta() ? "btn-ghost" : "btn-primary"} !px-3 !py-1.5 text-xs`}
            >
              <Download size={13} /> Descargar todos en ZIP
            </button>
            {bajando?.job === job.id && (
              <span className="flex items-center gap-2 text-xs text-mute">
                <Loader2 size={13} className="animate-spin" /> Descargando {bajando.hechos}/{bajando.total}…
              </span>
            )}
          </div>
        )}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {clips.map((c) => {
            const u = urls[c.index];
            const plantilla = (c as { plantilla?: string | null }).plantilla;
            const estiloMarco = (c as { estilo_marco?: string | null }).estilo_marco;
            const clipKey = `${job.id}-${c.index}`;
            return (
              <div key={c.index} className="overflow-hidden rounded-xl border border-line bg-panel-2">
                {u?.video ? (
                  <div className="aspect-[9/16] w-full">
                    <Reproductor src={u.video} />
                  </div>
                ) : (
                  <div className="flex aspect-[9/16] items-center justify-center text-xs text-mute">sin vista previa</div>
                )}
                <div className="space-y-2 p-3">
                  <p className="line-clamp-2 text-xs leading-snug">{c.titulo}</p>
                  {textoPuesto(c as { views?: number | null; puesto?: number | null; orden?: string | null }) && (
                    <p className="text-[11px] font-semibold text-emerald-400">
                      {textoPuesto(c as { views?: number | null; puesto?: number | null; orden?: string | null })}
                    </p>
                  )}
                  {plantilla && <p className="text-[11px] text-mute">{etiquetaPlantilla(plantilla)}</p>}
                  {(c as { version?: number }).version && (c as { version?: number }).version! > 1 && (
                    <p className="text-[11px] font-semibold text-brand-2">v{(c as { version?: number }).version}</p>
                  )}
                  {estiloMarco && <p className="text-[11px] text-mute">Marco · {estiloMarco}</p>}
                  {u?.video && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      <a href={u.video} download className="btn-primary !px-2.5 !py-1 text-xs">
                        <Download size={12} /> MP4
                      </a>
                      <Link
                        href={`/estudio/director?ref=${encodeURIComponent(job.id)}&clip=${c.index}`}
                        className="inline-flex items-center gap-1 rounded-lg border border-sky-400/40 bg-sky-400/15 px-2.5 py-1 text-xs font-semibold text-sky-300 transition hover:bg-sky-400/25"
                      >
                        <Sparkles size={12} /> Referencia IA
                      </Link>
                      <button
                        type="button"
                        disabled={llevandoEditar === clipKey}
                        onClick={() => llevarAEditar(clipKey, u.video, c.titulo)}
                        className="btn-ghost !px-2.5 !py-1 text-xs"
                      >
                        {llevandoEditar === clipKey ? <Loader2 size={12} className="animate-spin" /> : <Scissors size={12} />} Editar
                      </button>
                      <EnviarAGranja
                        etiqueta="Granja"
                        className="!px-2.5 !py-1 text-xs"
                        videos={[
                          {
                            nombre: `${slug(c.titulo)}.mp4`,
                            titulo: c.titulo.slice(0, 120),
                            obtener: () => blobDeUrl(u.video),
                          },
                        ]}
                      />
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <ToolHeader
        icon={<Download size={20} />}
        title="TikTok e Instagram"
        subtitle="Descarga videos individuales o perfiles completos de TikTok e Instagram sin marca de agua. Luego puedes descargarlos en MP4, mandarlos a Editar o usarlos como referencia en el Director IA para recrear el estilo con IA."
      />

      {!activo && !loading && (
        <div className="mb-4">
          <ErrorBox msg="Esta herramienta todavía no está activa. Vuelve pronto o escríbenos por WhatsApp." />
        </div>
      )}

      {/* Selector de modo: Link individual vs Perfil completo */}
      <div className="mb-4 inline-flex rounded-xl border border-line bg-panel p-1">
        <button
          type="button"
          onClick={() => {
            setModo("link");
            setError(null);
          }}
          className={`flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition ${
            modo === "link" ? "bg-brand/20 text-ink ring-1 ring-brand/50" : "text-mute hover:text-ink"
          }`}
        >
          <Link2 size={15} className={modo === "link" ? "text-brand-2" : ""} /> Link de video
        </button>
        <button
          type="button"
          onClick={() => {
            setModo("perfil");
            setError(null);
          }}
          className={`flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition ${
            modo === "perfil" ? "bg-brand/20 text-ink ring-1 ring-brand/50" : "text-mute hover:text-ink"
          }`}
        >
          <UserRound size={15} className={modo === "perfil" ? "text-brand-2" : ""} /> Perfil completo
        </button>
      </div>

      {modo === "link" ? (
        <div className="card space-y-4 p-5">
          <label className="block text-sm">
            <span className="flex items-center gap-2 font-semibold">
              Link de TikTok o Instagram
              {linkParsed && (
                <span className="rounded-md bg-emerald-400/15 px-2 py-0.5 text-xs font-semibold text-emerald-300">
                  {linkParsed.red === "instagram" ? "Instagram" : "TikTok"} detectado
                </span>
              )}
            </span>
            <input
              value={linkInput}
              onChange={(e) => setLinkInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") enviarLink(false);
              }}
              disabled={enviando || !activo}
              placeholder="https://www.tiktok.com/@usuario/video/... o https://www.instagram.com/reel/..."
              className="input mt-2"
            />
            {linkInput && !linkParsed && (
              <span className="mt-1 block text-xs text-red-400">
                Pega un link directo de video de TikTok (tiktok.com, vm.tiktok.com) o Reel/post de Instagram (instagram.com/reel/… o /p/…).
              </span>
            )}
            <span className="mt-1 block text-xs text-mute">
              Video público. Si quieres usarlo como referencia para recrearlo con IA, bájalo limpio (sin variación) o haz clic directo en «Descargar y abrir en Director IA».
            </span>
          </label>
          <SelectorVariacion value={selLink} onChange={setSelLink} disabled={enviando} />
          {selLink.variacion && <SelectorVersiones value={versionesLink} onChange={setVersionesLink} videos={1} disabled={enviando} />}
          <div className="flex flex-wrap items-center gap-3">
            <button onClick={() => enviarLink(false)} disabled={!activo || !linkParsed || enviando} className="btn-primary">
              {enviando ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />}
              {enviando ? "Enviando…" : "Descargar video"}
            </button>
            <button
              type="button"
              onClick={() => enviarLink(true)}
              disabled={!activo || !linkParsed || enviando}
              className="inline-flex items-center gap-2 rounded-xl border border-sky-400/40 bg-sky-400/15 px-4 py-2.5 text-sm font-semibold text-sky-300 transition hover:bg-sky-400/25 disabled:opacity-50"
            >
              <Sparkles size={16} /> Descargar y abrir en Director IA
            </button>
            <span className="text-sm">
              Costo: <span className="font-semibold text-brand-2">{costoLink} créditos</span>
            </span>
          </div>
        </div>
      ) : (
        <div className="card space-y-4 p-5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold">Red:</span>
            {(["tiktok", "instagram"] as const).map((r) => (
              <button
                key={r}
                type="button"
                disabled={enviando}
                onClick={() => setRedPerfil(r)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  redPerfil === r
                    ? "bg-brand/20 text-ink ring-1 ring-brand/50"
                    : "border border-line bg-panel-2 text-mute hover:text-ink"
                }`}
              >
                {r === "tiktok" ? "TikTok" : "Instagram"}
              </button>
            ))}
          </div>

          <label className="block text-sm">
            <span className="font-semibold">Usuario de {redPerfil === "instagram" ? "Instagram" : "TikTok"}</span>
            <input
              value={usuario}
              onChange={(e) => onUsuarioChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") enviarPerfil();
              }}
              disabled={enviando || !activo}
              placeholder={
                redPerfil === "instagram"
                  ? "@tucuenta o https://www.instagram.com/tucuenta/"
                  : "@tucuenta o https://www.tiktok.com/@tucuenta"
              }
              className="input mt-2"
            />
            {usuario && !handle && (
              <span className="mt-1 block text-xs text-red-400">
                Solo letras, números, punto y guion bajo (por ejemplo @tucuenta).
              </span>
            )}
            <span className="mt-1 block text-xs text-mute">
              Perfil público.{" "}
              {redPerfil === "instagram"
                ? "En Instagram se bajan los Reels/videos más recientes del perfil."
                : "Elige si bajas los más recientes o los más virales."}
            </span>
          </label>
          {redPerfil === "tiktok" ? (
            <SelectorOrden value={seleccion} onChange={setSeleccion} disabled={enviando} />
          ) : (
            <div className="flex flex-wrap items-center gap-4 text-sm">
              <label className="flex items-center gap-2">
                <span className="text-mute">Cuántos Reels bajar:</span>
                <input
                  type="number"
                  min={1}
                  max={PERFIL_MAX_VIDEOS}
                  value={seleccion.cantidad}
                  disabled={enviando}
                  onChange={(e) =>
                    setSeleccion((s) => ({ ...s, cantidad: Math.min(PERFIL_MAX_VIDEOS, Math.max(1, Number(e.target.value) || 1)) }))
                  }
                  className="input !w-20 !py-1.5 text-center"
                />
              </label>
            </div>
          )}
          <SelectorVariacion value={sel} onChange={setSel} disabled={enviando} />
          <SelectorVersiones value={versiones} onChange={setVersiones} videos={cantidad} disabled={enviando} />
          <div className="flex flex-wrap items-center gap-4">
            <button onClick={enviarPerfil} disabled={!activo || !handle || enviando} className="btn-primary">
              {enviando ? <Loader2 size={16} className="animate-spin" /> : <UserRound size={16} />}
              {enviando ? "Enviando…" : "Bajar videos"}
            </button>
            <GuardarPreconfig herramienta="perfil" valores={{ versiones, sel, seleccion }} disabled={enviando} />
            <span className="text-sm">
              Costo: <span className="font-semibold text-brand-2">{costoPerfil} créditos</span> por trabajo
            </span>
          </div>
        </div>
      )}

      {error && (
        <div className="mt-4">
          <ErrorBox msg={error} onClose={() => setError(null)} />
        </div>
      )}

      <div className="card mt-6 p-5">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-semibold">Mis descargas</h2>
          <button onClick={load} className="btn-ghost !py-1.5 text-xs">
            <RefreshCw size={13} /> Actualizar
          </button>
        </div>
        {loading ? (
          <p className="text-sm text-mute">
            <Loader2 size={14} className="mr-2 inline animate-spin" />
            Cargando…
          </p>
        ) : !jobs.length ? (
          <p className="text-sm text-mute">Aún no hay descargas. Pega un link o un usuario arriba.</p>
        ) : (
          <div className="space-y-2">
            {jobs.map((j) => {
              const ui = STATUS[j.status] || { label: j.status, cls: "text-mute" };
              const n = j.result?.clips?.length || 0;
              const esLink = j.options.tipo === "descargar";
              const redLabel = j.options.red === "instagram" ? "Instagram" : "TikTok";
              return (
                <div key={j.id} className="rounded-xl border border-line bg-panel-2 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-1.5 truncate text-sm font-semibold">
                        <span className="rounded bg-panel px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-brand-2">
                          {esLink ? `Link · ${redLabel}` : `Perfil · ${redLabel}`}
                        </span>
                        <span className="truncate">{j.nombre}</span>
                        {!esLink && (j.options.orden === "virales" || j.options.saltar)
                          ? ` · ${textoSeleccion(j.options.orden, j.options.saltar, j.options.max_videos || 1)}`
                          : ""}
                        {(j.options.versiones || 1) > 1 ? ` · ${j.options.versiones} versiones` : ""}
                        {j.options.variacion ? ` · ${textoVariacion(j.options.variacion, j.options.estilo, j.options.pantalla)}` : ""}
                      </p>
                      <p className="text-xs text-mute">
                        {fmtDate(j.created_at)}
                        {j.status === "procesando" && j.progress ? ` · ${j.progress}` : ""}
                        {j.status === "listo"
                          ? ` · ${n} ${n === 1 ? "video" : "videos"}${j.expired ? " (archivos borrados a las 48 h)" : ""}`
                          : ""}
                        {j.error ? ` · ${j.error}` : ""}
                        {j.options.cobro?.reembolsado ? " · créditos devueltos" : ""}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className={`text-xs font-semibold ${ui.cls}`}>
                        {["pendiente", "procesando"].includes(j.status) && <Loader2 size={11} className="mr-1 inline animate-spin" />}
                        {ui.label}
                      </span>
                      {j.status === "listo" && !j.expired && (
                        <button onClick={() => openDetail(j.id)} className="btn-primary !px-3 !py-1.5 text-xs">
                          <CheckCircle2 size={13} /> {open === j.id ? "Ocultar" : n === 1 ? "Ver video" : "Ver videos"}
                        </button>
                      )}
                      {j.status !== "procesando" && (
                        <button onClick={() => remove(j.id)} title="Borrar" className="btn-ghost !px-2 !py-1.5">
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>
                  </div>
                  {open === j.id &&
                    (detailLoading ? (
                      <p className="mt-3 text-xs text-mute">Cargando videos…</p>
                    ) : (
                      detail && renderVideos(detail.job, detail.urls)
                    ))}
                </div>
              );
            })}
          </div>
        )}
        <p className="mt-4 text-xs text-mute">
          Sin variación tarda unos segundos; con marco o fondo, menos de un minuto; con pantalla real, 2 a 4 minutos por video. Tope diario:{" "}
          {limiteLink} links y {limite} perfiles. Los archivos se guardan 48 h. Si algo falla, devolvemos tus créditos.
        </p>
      </div>
      {modo === "perfil" && redPerfil === "tiktok" && <Bucles tool="perfil" precio={precio} precioVariacion={precioVariacion} />}
    </div>
  );
}
