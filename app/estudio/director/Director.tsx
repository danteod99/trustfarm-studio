"use client";

// Agente Director IA (100 % Gemini):
//  1) Toma un video de referencia (link de TikTok/Instagram, MP4 subido o solo idea) + tu adaptación.
//  2) Gemini analiza el video (imagen + audio) y arma Biblia fija + guion por escenas editables.
//  3) Paso a paso con control de costo: generas o subes la imagen inicial de cada escena, la apruebas,
//     y luego animas con el modelo de video que elijas. Al final unes escenas o envías a la granja.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Clapperboard,
  Copy,
  Download,
  Film,
  ImageIcon,
  ImagePlus,
  Link2,
  Loader2,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
} from "lucide-react";
import CrearEditar from "@/app/components/CrearEditar";
import Reproductor from "@/app/components/Reproductor";
import type { PublicGeneration } from "@/app/components/GenerationCard";
import EnviarAGranja, { blobDeUrl } from "@/app/editar/EnviarAGranja";
import { ErrorBox } from "@/app/editar/ToolHeader";
import {
  MODELS,
  creditCost,
  getModel,
  type Aspect,
  type ModelDef,
  type Resolution,
} from "@/app/lib/catalog";
import { parsearUrlSocial, type RedSocial } from "@/app/lib/descarga-social";
import {
  DIRECTOR_IDIOMAS,
  DIRECTOR_MAX_BYTES,
  type DirectorAnalisis,
  type DirectorBiblia,
  type DirectorConfig,
  type DirectorEscena,
  type DirectorFuente,
  type DirectorIdioma,
  type DirectorModo,
} from "@/app/lib/director-ia";

interface ProjectSummary {
  id: string;
  titulo: string;
  fuente: DirectorFuente;
  config: DirectorConfig;
  status: string;
  escenasCount: number;
  created_at: string;
  updated_at: string;
}

interface DirectorProject {
  id: string;
  titulo: string;
  fuente: DirectorFuente;
  config: DirectorConfig;
  analisis: DirectorAnalisis;
  biblia: DirectorBiblia;
  escenas: DirectorEscena[];
  status: string;
  created_at: string;
  updated_at: string;
}

interface PresetItem {
  id: string;
  kind: "character" | "style";
  name: string;
  description: string;
}

interface SceneModelOpts {
  imageModel: string;
  videoModel: string;
  duration: number;
  resolution: Resolution;
  usarImagen: boolean;
}

const MAX_FOTO_SIDE = 1536;
const fmtDate = (iso: string) =>
  new Date(iso).toLocaleString("es-PE", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });

async function fileToJpegBase64(file: File): Promise<{ data: string; mime: string }> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_FOTO_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const dataUrl = canvas.toDataURL("image/jpeg", 0.9);
  return { data: dataUrl.split(",")[1], mime: "image/jpeg" };
}

function defaultSceneOpts(videoModels: ModelDef[], imageModels: ModelDef[], escenaDur?: number): SceneModelOpts {
  const vm = videoModels.find((m) => m.id === "veo-fast") || videoModels[0];
  const im = imageModels.find((m) => m.id === "nano-banana-2") || imageModels[0];
  const dur = vm.durations?.includes(escenaDur || 8) ? escenaDur || 8 : vm.durations ? Math.max(...vm.durations) : 8;
  return {
    imageModel: im.id,
    videoModel: vm.id,
    duration: dur,
    resolution: (vm.resolutions?.[0] || "720p") as Resolution,
    usarImagen: true,
  };
}

export default function Director({
  initialBalance,
  free,
  precioAnalizar,
  precioDescargar,
}: {
  initialBalance: number;
  free: boolean;
  precioAnalizar: number;
  precioDescargar: number;
}) {
  const router = useRouter();
  const imageModels = useMemo(() => MODELS.filter((m) => m.kind === "image" && (!m.adminOnly || free)), [free]);
  const videoModels = useMemo(() => MODELS.filter((m) => m.kind === "video" && (!m.adminOnly || free)), [free]);

  const [balance, setBalance] = useState(initialBalance);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [presets, setPresets] = useState<PresetItem[]>([]);
  const [warning, setWarning] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Paso 1: Referencia + Configuración
  const [sourceTab, setSourceTab] = useState<"link" | "subida" | "idea">("link");
  const [linkInput, setLinkInput] = useState("");
  const [downloadingRef, setDownloadingRef] = useState(false);
  const [refJob, setRefJob] = useState<{
    id: string;
    clipIndex?: number;
    status: string;
    progress?: string | null;
    error?: string | null;
    videoUrl?: string | null;
    caption?: string | null;
    red?: RedSocial;
  } | null>(null);

  const [uploadingMp4, setUploadingMp4] = useState(false);
  const [uploadedRef, setUploadedRef] = useState<{ path: string; name: string; previewUrl: string } | null>(null);
  const videoFileRef = useRef<HTMLInputElement>(null);

  const [adaptacion, setAdaptacion] = useState("");
  const [aspecto, setAspecto] = useState<Aspect>("9:16");
  const [idioma, setIdioma] = useState<DirectorIdioma>("es-pe");
  const [modo, setModo] = useState<DirectorModo>("corto");
  const [numEscenas, setNumEscenas] = useState(3);
  const [conDialogo, setConDialogo] = useState(false);
  const [characterId, setCharacterId] = useState("");
  const [styleId, setStyleId] = useState("");
  const [analizando, setAnalizando] = useState(false);

  // Paso 2 y 3: Proyecto activo
  const [active, setActive] = useState<DirectorProject | null>(null);
  const [generations, setGenerations] = useState<Record<string, PublicGeneration>>({});
  const [customImages, setCustomImages] = useState<Record<string, string>>({});
  const [refVideoUrl, setRefVideoUrl] = useState<string | null>(null);
  const [sceneOpts, setSceneOpts] = useState<Record<number, SceneModelOpts>>({});
  const [busyScene, setBusyScene] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedToast, setSavedToast] = useState(false);
  const [showAnalisis, setShowAnalisis] = useState(true);
  const [showBiblia, setShowBiblia] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const linkParsed = parsearUrlSocial(linkInput);
  const characters = presets.filter((p) => p.kind === "character");
  const styles = presets.filter((p) => p.kind === "style");

  const loadProjects = useCallback(async () => {
    const r = await fetch("/api/director");
    if (!r.ok) return;
    const d = await r.json();
    setProjects(d.projects || []);
    if (d.warning) setWarning(d.warning);
  }, []);

  const openProject = useCallback(
    async (id: string) => {
      setError(null);
      const r = await fetch(`/api/director/${encodeURIComponent(id)}`);
      const d = await r.json().catch(() => ({}));
      if (!r.ok) {
        setError(d.error || "No se pudo abrir el proyecto.");
        return;
      }
      const proj = d.project as DirectorProject;
      setActive(proj);
      setGenerations(d.generations || {});
      setCustomImages(d.customImages || {});
      setRefVideoUrl(d.refVideoUrl || null);
      setSceneOpts((prev) => {
        const next = { ...prev };
        proj.escenas.forEach((e, idx) => {
          if (!next[idx]) next[idx] = defaultSceneOpts(videoModels, imageModels, e.duracion_seg);
        });
        return next;
      });
    },
    [imageModels, videoModels]
  );

  // Cargar proyectos, presets y ?ref=<jobId>&clip=<idx> o ?proyecto=<id>.
  useEffect(() => {
    loadProjects();
    fetch("/api/presets")
      .then((r) => (r.ok ? r.json() : { presets: [] }))
      .then((d) => setPresets(d.presets || []))
      .catch(() => {});

    const q = new URLSearchParams(window.location.search);
    const refId = q.get("ref");
    const clipParam = q.get("clip");
    const projId = q.get("proyecto");
    if (projId) {
      openProject(projId);
    } else if (refId) {
      setSourceTab("link");
      setRefJob({ id: refId, clipIndex: clipParam ? Number(clipParam) : undefined, status: "pendiente" });
    }
  }, [loadProjects, openProject]);

  // Polling de la descarga del video de referencia mientras esté pendiente/procesando.
  useEffect(() => {
    if (!refJob || (refJob.status !== "pendiente" && refJob.status !== "procesando")) return;
    let cancelled = false;
    const poll = async () => {
      try {
        const r = await fetch(`/api/editar/clips/${encodeURIComponent(refJob.id)}`);
        if (!r.ok || cancelled) return;
        const d = await r.json();
        const j = d.job;
        const clips = (j?.result?.clips || []) as Array<{ index: number; titulo?: string }>;
        const chosen = (refJob.clipIndex ? clips.find((c) => c.index === refJob.clipIndex) : null) || clips[0];
        const videoUrl = chosen ? d.urls?.[chosen.index]?.video || null : null;
        setRefJob({
          id: refJob.id,
          clipIndex: chosen?.index ?? refJob.clipIndex,
          status: j.status,
          progress: j.progress,
          error: j.error,
          videoUrl,
          caption: chosen?.titulo || null,
          red: j.options?.red || "tiktok",
        });
      } catch {
        // reintenta en el próximo tick
      }
    };
    poll();
    const t = setInterval(poll, 3500);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, [refJob?.id, refJob?.status, refJob?.clipIndex]);

  // Polling de generaciones activas dentro del proyecto abierto.
  const hasRunningGens = useMemo(
    () => Object.values(generations).some((g) => ["queued", "running", "finalizing"].includes(g.status)),
    [generations]
  );
  useEffect(() => {
    if (!active || !hasRunningGens) return;
    const t = setInterval(async () => {
      const r = await fetch(`/api/director/${encodeURIComponent(active.id)}`);
      if (!r.ok) return;
      const d = await r.json();
      setGenerations(d.generations || {});
    }, 4000);
    return () => clearInterval(t);
  }, [active, hasRunningGens]);

  const descargarLinkReferencia = async () => {
    if (!linkParsed || downloadingRef) return;
    setError(null);
    setDownloadingRef(true);
    try {
      const r = await fetch("/api/editar/descargar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: linkParsed.url, variacion: null }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "No se pudo iniciar la descarga.");
      setRefJob({ id: d.jobId, status: "pendiente", progress: "En cola", red: linkParsed.red });
      setLinkInput("");
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo descargar el link.");
    } finally {
      setDownloadingRef(false);
    }
  };

  const subirVideoLocal = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    if (!f.type.startsWith("video/")) return setError("Sube un archivo de video MP4, MOV o WEBM.");
    if (f.size > DIRECTOR_MAX_BYTES) return setError("El video pesa más de 80 MB. Recórtalo un poco antes de subir.");
    setError(null);
    setUploadingMp4(true);
    try {
      const r = await fetch("/api/director/subir", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contentType: f.type || "video/mp4", bytes: f.size }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "No se pudo preparar la subida.");
      const put = await fetch(d.signedUrl, {
        method: "PUT",
        headers: { "Content-Type": d.contentType || "video/mp4" },
        body: f,
      });
      if (!put.ok) throw new Error("No se pudo subir el video al servidor.");
      if (uploadedRef?.previewUrl) URL.revokeObjectURL(uploadedRef.previewUrl);
      setUploadedRef({ path: d.path, name: f.name, previewUrl: URL.createObjectURL(f) });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error subiendo el video.");
    } finally {
      setUploadingMp4(false);
    }
  };

  const referenciaLista =
    (sourceTab === "link" && refJob?.status === "listo") ||
    (sourceTab === "subida" && !!uploadedRef) ||
    (sourceTab === "idea" && adaptacion.trim().length >= 6);

  const analizar = async () => {
    if (!referenciaLista || analizando) return;
    setError(null);
    setAnalizando(true);
    try {
      const fuente: DirectorFuente =
        sourceTab === "link" && refJob
          ? { tipo: "descarga", job_id: refJob.id, clip_index: refJob.clipIndex, red: refJob.red }
          : sourceTab === "subida" && uploadedRef
            ? { tipo: "subida", storage_path: uploadedRef.path }
            : { tipo: "idea" };

      const r = await fetch("/api/director/analizar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fuente,
          config: {
            adaptacion,
            aspecto,
            idioma,
            modo,
            num_escenas: modo === "corto" ? 1 : numEscenas,
            con_dialogo: conDialogo,
            character_id: characterId || undefined,
            style_id: styleId || undefined,
          },
        }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "No se pudo analizar el video.");
      if (typeof d.balance === "number") setBalance(d.balance);
      await loadProjects();
      await openProject(d.project.id);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error al analizar.");
    } finally {
      setAnalizando(false);
    }
  };

  const guardarProyecto = async () => {
    if (!active || saving) return;
    setSaving(true);
    setError(null);
    try {
      const r = await fetch(`/api/director/${encodeURIComponent(active.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ titulo: active.titulo, biblia: active.biblia, escenas: active.escenas }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "No se pudo guardar.");
      setActive(d.project);
      setSavedToast(true);
      setTimeout(() => setSavedToast(false), 2000);
      loadProjects();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error guardando cambios.");
    } finally {
      setSaving(false);
    }
  };

  const borrarProyecto = async (id: string) => {
    const r = await fetch(`/api/director/${encodeURIComponent(id)}`, { method: "DELETE" });
    if (!r.ok) return;
    if (active?.id === id) setActive(null);
    loadProjects();
  };

  const ejecutarEscena = async (idx: number, accion: "imagen" | "video") => {
    if (!active || busyScene) return;
    const escena = active.escenas[idx];
    const opts = sceneOpts[idx] || defaultSceneOpts(videoModels, imageModels, escena.duracion_seg);
    setError(null);
    setBusyScene(`${idx}-${accion}`);
    try {
      const r = await fetch(`/api/director/${encodeURIComponent(active.id)}/escena`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          accion === "imagen"
            ? {
                escenaIndex: idx,
                accion: "imagen",
                model: opts.imageModel,
                aspect: active.config.aspecto || "9:16",
                prompt: escena.prompt_imagen,
              }
            : {
                escenaIndex: idx,
                accion: "video",
                model: opts.videoModel,
                aspect: active.config.aspecto || "9:16",
                duration: opts.duration,
                resolution: opts.resolution,
                prompt: escena.prompt_video,
                usarImagen: opts.usarImagen,
              }
        ),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "No se pudo generar la escena.");
      setActive((p) => (p ? { ...p, escenas: d.escenas } : p));
      if (d.generation) setGenerations((g) => ({ ...g, [d.generation.id]: d.generation }));
      if (typeof d.balance === "number") setBalance(d.balance);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo generar.");
    } finally {
      setBusyScene(null);
    }
  };

  const subirFotoEscena = async (idx: number, file: File) => {
    if (!active || busyScene) return;
    if (!file.type.startsWith("image/")) return setError("Sube una foto JPG, PNG o WEBP.");
    setError(null);
    setBusyScene(`${idx}-foto`);
    try {
      const img = await fileToJpegBase64(file);
      const r = await fetch(`/api/director/${encodeURIComponent(active.id)}/escena`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ escenaIndex: idx, accion: "foto_propia", customImage: img }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "No se pudo subir la foto.");
      setActive((p) => (p ? { ...p, escenas: d.escenas } : p));
      if (d.path && d.customImageUrl) setCustomImages((m) => ({ ...m, [d.path]: d.customImageUrl }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error subiendo tu foto.");
    } finally {
      setBusyScene(null);
    }
  };

  const copiar = (key: string, text: string) => {
    navigator.clipboard.writeText(text).catch(() => {});
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1500);
  };

  const videosListos = useMemo(() => {
    if (!active) return [];
    return active.escenas
      .map((e) => {
        const g = e.video_generation_id ? generations[e.video_generation_id] : null;
        return g && g.status === "done" && g.url ? { escena: e, gen: g } : null;
      })
      .filter((x): x is { escena: DirectorEscena; gen: PublicGeneration } => !!x);
  }, [active, generations]);

  const unirHref =
    videosListos.length >= 2
      ? `/editar/unir?ids=${encodeURIComponent(videosListos.map((v) => v.gen.id).join(","))}`
      : null;

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      {/* Encabezado */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <Link href="/estudio" className="mb-2 inline-flex items-center gap-1.5 text-xs text-mute hover:text-ink">
            <ArrowLeft size={14} /> Volver al Estudio
          </Link>
          <h1 className="flex items-center gap-2.5 text-2xl font-bold">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-400/15 text-sky-300 ring-1 ring-sky-400/30">
              <Sparkles size={18} />
            </span>
            Director IA
          </h1>
          <p className="mt-1 text-sm text-mute">
            Toma un video de TikTok o Instagram como referencia (o sube tu MP4) y deja que Gemini arme la Biblia, el guion y cada toma paso a paso con control de costo.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <Link href="/editar/perfil" className="btn-ghost text-xs">
            <Download size={14} /> Descargar TikTok / IG
          </Link>
          <span className="rounded-xl border border-line bg-panel px-3 py-2 text-xs text-mute">
            Saldo: <strong className="text-brand-2">{free ? "Admin (gratis)" : `${balance} créditos`}</strong>
          </span>
        </div>
      </div>

      {warning && (
        <div className="mb-4 rounded-xl border border-amber-400/30 bg-amber-400/10 px-4 py-3 text-sm text-amber-200">
          {warning}
        </div>
      )}
      {error && (
        <div className="mb-4">
          <ErrorBox msg={error} onClose={() => setError(null)} />
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[380px_1fr]">
        {/* Columna izquierda: Nuevo análisis + proyectos guardados */}
        <aside className="space-y-5">
          <section className="card space-y-4 border-brand/30 bg-panel/90 p-5">
            <CrearEditar activo="crear" />

            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-mute">1. Video de referencia</p>
              <div className="grid grid-cols-3 gap-1 rounded-xl border border-line bg-panel-2 p-1 text-xs">
                {[
                  { id: "link" as const, label: "TikTok / IG", Icon: Link2 },
                  { id: "subida" as const, label: "Subir MP4", Icon: Upload },
                  { id: "idea" as const, label: "Solo idea", Icon: Wand2 },
                ].map(({ id, label, Icon }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setSourceTab(id)}
                    className={`flex items-center justify-center gap-1 rounded-lg py-1.5 font-semibold transition ${
                      sourceTab === id ? "bg-brand/20 text-ink ring-1 ring-brand/50" : "text-mute hover:text-ink"
                    }`}
                  >
                    <Icon size={13} /> {label}
                  </button>
                ))}
              </div>
            </div>

            {sourceTab === "link" && (
              <div className="space-y-2.5">
                <input
                  value={linkInput}
                  onChange={(e) => setLinkInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") descargarLinkReferencia();
                  }}
                  disabled={downloadingRef}
                  placeholder="https://www.tiktok.com/... o instagram.com/reel/..."
                  className="input text-xs"
                />
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={descargarLinkReferencia}
                    disabled={!linkParsed || downloadingRef}
                    className="btn-ghost !py-1.5 text-xs"
                  >
                    {downloadingRef ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />}
                    {downloadingRef ? "Encolando…" : `Bajar referencia (${free ? "gratis" : `${precioDescargar} cr.`})`}
                  </button>
                  {linkParsed && (
                    <span className="text-[11px] font-semibold text-emerald-400">
                      {linkParsed.red === "instagram" ? "Instagram" : "TikTok"}
                    </span>
                  )}
                </div>

                {refJob && (
                  <div className="rounded-xl border border-line bg-panel-2 p-3 text-xs">
                    {refJob.status === "pendiente" || refJob.status === "procesando" ? (
                      <p className="flex items-center gap-2 text-brand-2">
                        <Loader2 size={14} className="animate-spin" />
                        {refJob.progress || "Descargando video de referencia…"}
                      </p>
                    ) : refJob.status === "error" ? (
                      <div className="space-y-1.5 text-red-400">
                        <p>{refJob.error || "No se pudo descargar ese enlace."}</p>
                        <button type="button" onClick={() => setSourceTab("subida")} className="underline">
                          Subir el MP4 desde mi PC →
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <p className="flex items-center justify-between font-semibold text-emerald-400">
                          <span>✓ Referencia lista ({refJob.red === "instagram" ? "Instagram" : "TikTok"})</span>
                          <button type="button" onClick={() => setRefJob(null)} className="text-mute hover:text-ink">
                            Quitar
                          </button>
                        </p>
                        {refJob.videoUrl && (
                          <div className="mx-auto max-w-[160px] overflow-hidden rounded-lg border border-line">
                            <div className="aspect-[9/16]">
                              <Reproductor src={refJob.videoUrl} />
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {sourceTab === "subida" && (
              <div className="space-y-2">
                <input ref={videoFileRef} type="file" accept="video/mp4,video/quicktime,video/webm" onChange={subirVideoLocal} className="hidden" />
                <button
                  type="button"
                  disabled={uploadingMp4}
                  onClick={() => videoFileRef.current?.click()}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-line bg-panel-2 py-4 text-xs font-semibold text-mute transition hover:border-brand/50 hover:text-ink"
                >
                  {uploadingMp4 ? <Loader2 size={15} className="animate-spin" /> : <Upload size={15} />}
                  {uploadingMp4 ? "Subiendo video…" : uploadedRef ? `Cambiar video (${uploadedRef.name})` : "Elegir MP4 / MOV (máx. 80 MB)"}
                </button>
                {uploadedRef && (
                  <div className="mx-auto max-w-[160px] overflow-hidden rounded-lg border border-line">
                    <div className="aspect-[9/16]">
                      <Reproductor src={uploadedRef.previewUrl} />
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Paso 2 del formulario: adaptación y parámetros */}
            <div className="space-y-3 border-t border-line pt-4">
              <label className="block text-xs">
                <span className="font-semibold uppercase tracking-wider text-mute">
                  2. {sourceTab === "idea" ? "Tu idea de video" : "Cómo quieres adaptarlo (opcional)"}
                </span>
                <textarea
                  rows={3}
                  value={adaptacion}
                  onChange={(e) => setAdaptacion(e.target.value)}
                  placeholder={
                    sourceTab === "idea"
                      ? "Ej: Un corto viral de una granja de 20 iPhones en un escritorio oscuro mostrando cómo publican 24/7…"
                      : "Ej: Mantén el mismo gancho y ritmo, pero adaptado a vender mis cajas de granjas de celulares / mi producto…"
                  }
                  className="input mt-1.5 text-xs"
                />
              </label>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <label className="block">
                  <span className="text-mute">Modalidad</span>
                  <select
                    value={modo}
                    onChange={(e) => {
                      const m = e.target.value as DirectorModo;
                      setModo(m);
                      setConDialogo(m === "historia");
                    }}
                    className="input mt-1 !py-1.5 text-xs"
                  >
                    <option value="corto">Corto viral (1 toma · 8 s)</option>
                    <option value="historia">Historia (2–4 tomas × 8 s)</option>
                  </select>
                </label>

                <label className="block">
                  <span className="text-mute">Formato</span>
                  <select value={aspecto} onChange={(e) => setAspecto(e.target.value as Aspect)} className="input mt-1 !py-1.5 text-xs">
                    <option value="9:16">Vertical 9:16</option>
                    <option value="16:9">Horizontal 16:9</option>
                    <option value="1:1">Cuadrado 1:1</option>
                  </select>
                </label>
              </div>

              {modo === "historia" && (
                <label className="flex items-center justify-between text-xs">
                  <span className="text-mute">Cantidad de escenas</span>
                  <select
                    value={numEscenas}
                    onChange={(e) => setNumEscenas(Number(e.target.value))}
                    className="input !w-24 !py-1 text-xs"
                  >
                    <option value={2}>2 tomas</option>
                    <option value={3}>3 tomas</option>
                    <option value={4}>4 tomas</option>
                  </select>
                </label>
              )}

              <div className="grid grid-cols-2 gap-2 text-xs">
                <label className="block">
                  <span className="text-mute">Idioma / acento</span>
                  <select value={idioma} onChange={(e) => setIdioma(e.target.value as DirectorIdioma)} className="input mt-1 !py-1.5 text-xs">
                    {Object.entries(DIRECTOR_IDIOMAS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex items-end pb-1.5">
                  <span className="flex cursor-pointer items-center gap-2">
                    <input type="checkbox" checked={conDialogo} onChange={(e) => setConDialogo(e.target.checked)} />
                    <span>Con diálogo hablado</span>
                  </span>
                </label>
              </div>

              {(characters.length > 0 || styles.length > 0) && (
                <div className="grid grid-cols-2 gap-2 text-xs">
                  {characters.length > 0 && (
                    <label className="block">
                      <span className="text-mute">Personaje guardado</span>
                      <select value={characterId} onChange={(e) => setCharacterId(e.target.value)} className="input mt-1 !py-1.5 text-xs">
                        <option value="">Auto (IA decide)</option>
                        {characters.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  {styles.length > 0 && (
                    <label className="block">
                      <span className="text-mute">Estilo guardado</span>
                      <select value={styleId} onChange={(e) => setStyleId(e.target.value)} className="input mt-1 !py-1.5 text-xs">
                        <option value="">Del video de referencia</option>
                        {styles.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                </div>
              )}

              <button
                type="button"
                disabled={!referenciaLista || analizando}
                onClick={analizar}
                className="btn-primary w-full justify-center"
              >
                {analizando ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} />}
                {analizando
                  ? "Analizando con Gemini…"
                  : `Analizar y armar guion (${free ? "gratis" : `${precioAnalizar} cr.`})`}
              </button>
              <p className="text-[11px] text-mute">
                Las imágenes y videos se generan después, escena por escena, solo cuando tú los apruebes.
              </p>
            </div>
          </section>

          {/* Proyectos guardados */}
          <section className="card p-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-mute">Mis guiones guardados</h2>
              <button type="button" onClick={loadProjects} className="text-xs text-mute hover:text-ink">
                <RefreshCw size={12} />
              </button>
            </div>
            {!projects.length ? (
              <p className="text-xs text-mute">Todavía no has creado ningún proyecto con el Director IA.</p>
            ) : (
              <div className="space-y-1.5">
                {projects.map((p) => (
                  <div
                    key={p.id}
                    className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-xs transition ${
                      active?.id === p.id
                        ? "border-brand/50 bg-brand/15 text-ink"
                        : "border-line bg-panel-2 text-mute hover:text-ink"
                    }`}
                  >
                    <button type="button" onClick={() => openProject(p.id)} className="min-w-0 flex-1 text-left">
                      <p className="truncate font-semibold text-ink">{p.titulo}</p>
                      <p className="text-[11px] text-mute">
                        {p.escenasCount} {p.escenasCount === 1 ? "escena" : "escenas"} · {fmtDate(p.updated_at)}
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => borrarProyecto(p.id)}
                      title="Borrar proyecto"
                      className="p-1 text-mute hover:text-red-400"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </aside>

        {/* Columna derecha: Espacio de trabajo del proyecto activo */}
        <main className="space-y-5">
          {!active ? (
            <div className="card flex min-h-[420px] flex-col items-center justify-center p-8 text-center">
              <Sparkles size={32} className="mb-3 text-brand-2" />
              <h2 className="text-lg font-semibold">Tu estudio de dirección con Gemini</h2>
              <p className="mt-2 max-w-md text-sm text-mute">
                Pega un link de TikTok o Instagram a la izquierda (o sube un MP4), escribe cómo quieres adaptarlo a tu negocio y el Director IA desarmará el video original para entregarte Biblia, imágenes iniciales y clips listos para publicar.
              </p>
            </div>
          ) : (
            <>
              {/* Cabecera del proyecto */}
              <div className="card flex flex-wrap items-center justify-between gap-3 p-4">
                <input
                  value={active.titulo}
                  onChange={(e) => setActive({ ...active, titulo: e.target.value })}
                  className="min-w-0 flex-1 bg-transparent text-lg font-bold outline-none focus:underline"
                />
                <div className="flex flex-wrap items-center gap-2">
                  <button type="button" onClick={guardarProyecto} disabled={saving} className="btn-ghost !py-1.5 text-xs">
                    {saving ? <Loader2 size={13} className="animate-spin" /> : savedToast ? <Check size={13} className="text-emerald-400" /> : <Save size={13} />}
                    {savedToast ? "Guardado" : "Guardar cambios"}
                  </button>
                  {unirHref && (
                    <Link href={unirHref} className="btn-primary !py-1.5 text-xs">
                      <Film size={13} /> Unir {videosListos.length} escenas
                    </Link>
                  )}
                  {videosListos.length > 0 && (
                    <EnviarAGranja
                      etiqueta={videosListos.length === 1 ? "Enviar a la granja" : `Enviar ${videosListos.length} a granja`}
                      className="!py-1.5 text-xs"
                      videos={videosListos.map(({ escena, gen }) => ({
                        nombre: `escena-${escena.numero}.mp4`,
                        titulo: (escena.frase_hook || escena.titulo || active.titulo).slice(0, 120),
                        obtener: () => blobDeUrl(gen.url!),
                      }))}
                    />
                  )}
                </div>
              </div>

              {/* Análisis del video de referencia */}
              <section className="card p-4">
                <button
                  type="button"
                  onClick={() => setShowAnalisis((v) => !v)}
                  className="flex w-full items-center justify-between text-left"
                >
                  <span className="flex items-center gap-2 text-sm font-semibold">
                    <Clapperboard size={16} className="text-brand-2" /> Análisis de la referencia (Gemini)
                  </span>
                  {showAnalisis ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                </button>
                {showAnalisis && (
                  <div className="mt-3 grid gap-4 sm:grid-cols-[1fr_150px]">
                    <div className="space-y-2 text-xs leading-relaxed">
                      {active.analisis.resumen && <p className="text-ink">{active.analisis.resumen}</p>}
                      <div className="grid gap-2 sm:grid-cols-2">
                        {[
                          ["Gancho", active.analisis.gancho],
                          ["Ritmo", active.analisis.ritmo],
                          ["Estilo visual", active.analisis.estilo_visual],
                          ["Iluminación", active.analisis.iluminacion],
                          ["Estructura", active.analisis.estructura],
                          ["Audio original", active.analisis.audio_original],
                        ]
                          .filter(([, v]) => !!v)
                          .map(([k, v]) => (
                            <div key={k} className="rounded-lg border border-line bg-panel-2 p-2.5">
                              <p className="text-[10px] font-semibold uppercase tracking-wider text-brand-2">{k}</p>
                              <p className="mt-0.5 text-mute">{v}</p>
                            </div>
                          ))}
                      </div>
                    </div>
                    {refVideoUrl && (
                      <div className="overflow-hidden rounded-xl border border-line bg-panel-2">
                        <div className="aspect-[9/16]">
                          <Reproductor src={refVideoUrl} />
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </section>

              {/* Biblia editable */}
              <section className="card p-4">
                <button
                  type="button"
                  onClick={() => setShowBiblia((v) => !v)}
                  className="flex w-full items-center justify-between text-left"
                >
                  <span className="flex items-center gap-2 text-sm font-semibold">
                    <BookOpen size={16} className="text-brand-2" /> Biblia fija del video (personaje, escenario, realismo)
                  </span>
                  {showBiblia ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                </button>
                {showBiblia && (
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    {(
                      [
                        ["personaje", "Personaje"],
                        ["escenario", "Escenario"],
                        ["estilo", "Estilo visual"],
                        ["objetos_clave", "Objetos clave"],
                        ["realismo", "Bloque de realismo (sombras e imperfecciones)"],
                        ["negativos", "Negativos (evitar)"],
                      ] as const
                    ).map(([campo, label]) => (
                      <label key={campo} className="block text-xs">
                        <span className="font-semibold text-mute">{label}</span>
                        <textarea
                          rows={2}
                          value={active.biblia[campo] || ""}
                          onChange={(e) =>
                            setActive({ ...active, biblia: { ...active.biblia, [campo]: e.target.value } })
                          }
                          className="input mt-1 text-xs"
                        />
                      </label>
                    ))}
                  </div>
                )}
              </section>

              {/* Escenas paso a paso */}
              <div className="space-y-4">
                {active.escenas.map((escena, idx) => {
                  const opts = sceneOpts[idx] || defaultSceneOpts(videoModels, imageModels, escena.duracion_seg);
                  const imgModel = getModel(opts.imageModel) || imageModels[0];
                  const vidModel = getModel(opts.videoModel) || videoModels[0];
                  const imgCost = free ? 0 : creditCost(imgModel, { aspect: active.config.aspecto || "9:16" });
                  const vidCost = free
                    ? 0
                    : creditCost(vidModel, {
                        aspect: active.config.aspecto || "9:16",
                        duration: opts.duration,
                        resolution: opts.resolution,
                      });

                  const imgGen = escena.image_generation_id ? generations[escena.image_generation_id] : null;
                  const vidGen = escena.video_generation_id ? generations[escena.video_generation_id] : null;
                  const customUrl = escena.custom_image_path ? customImages[escena.custom_image_path] : null;
                  const previewImgUrl = customUrl || (imgGen?.status === "done" ? imgGen.url : null);
                  const imgRunning = !!imgGen && ["queued", "running", "finalizing"].includes(imgGen.status);
                  const vidRunning = !!vidGen && ["queued", "running", "finalizing"].includes(vidGen.status);

                  const setOpt = (patch: Partial<SceneModelOpts>) =>
                    setSceneOpts((prev) => ({ ...prev, [idx]: { ...opts, ...patch } }));

                  const updateEscena = (patch: Partial<DirectorEscena>) =>
                    setActive((p) =>
                      p
                        ? { ...p, escenas: p.escenas.map((e, i) => (i === idx ? { ...e, ...patch } : e)) }
                        : p
                    );

                  return (
                    <section key={escena.numero} className="card space-y-4 p-5">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <p className="text-xs font-semibold uppercase tracking-wider text-brand-2">
                            Escena {escena.numero} · {escena.duracion_seg} s
                          </p>
                          <h3 className="text-base font-bold">{escena.titulo}</h3>
                          {escena.resumen_es && <p className="mt-0.5 text-xs text-mute">{escena.resumen_es}</p>}
                        </div>
                        {escena.continuidad && (
                          <span className="rounded-lg border border-line bg-panel-2 px-2.5 py-1 text-[11px] text-mute">
                            Continuidad: {escena.continuidad}
                          </span>
                        )}
                      </div>

                      {escena.frase_hook && (
                        <div className="flex items-center justify-between gap-2 rounded-lg border border-sky-400/25 bg-sky-400/10 px-3 py-2 text-xs">
                          <div className="min-w-0">
                            <span className="font-semibold text-sky-300">Frase / hook sugerido: </span>
                            <span className="text-ink">{escena.frase_hook}</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => copiar(`hook-${idx}`, escena.frase_hook)}
                            className="shrink-0 text-sky-300 hover:text-sky-200"
                            title="Copiar frase"
                          >
                            {copiedKey === `hook-${idx}` ? <Check size={14} /> : <Copy size={14} />}
                          </button>
                        </div>
                      )}

                      <div className="grid gap-4 md:grid-cols-2">
                        {/* Bloque A: Imagen inicial */}
                        <div className="space-y-3 rounded-xl border border-line bg-panel-2 p-3.5">
                          <div className="flex items-center justify-between">
                            <span className="flex items-center gap-1.5 text-xs font-semibold">
                              <ImageIcon size={14} className="text-brand-2" /> Paso A · Imagen inicial
                            </span>
                            <label className="cursor-pointer text-[11px] font-semibold text-sky-300 hover:underline">
                              <input
                                type="file"
                                accept="image/jpeg,image/png,image/webp"
                                className="hidden"
                                onChange={(e) => {
                                  const f = e.target.files?.[0];
                                  e.target.value = "";
                                  if (f) subirFotoEscena(idx, f);
                                }}
                              />
                              <ImagePlus size={12} className="mr-1 inline" /> Subir mi foto
                            </label>
                          </div>

                          <textarea
                            rows={4}
                            value={escena.prompt_imagen}
                            onChange={(e) => updateEscena({ prompt_imagen: e.target.value })}
                            className="input text-xs"
                          />

                          <div className="flex flex-wrap items-center gap-2">
                            <select
                              value={opts.imageModel}
                              onChange={(e) => setOpt({ imageModel: e.target.value })}
                              className="input !w-auto flex-1 !py-1.5 text-xs"
                            >
                              {imageModels.map((m) => (
                                <option key={m.id} value={m.id}>
                                  {m.name} ({free ? "gratis" : `${creditCost(m, { aspect: active.config.aspecto || "9:16" })} cr.`})
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              disabled={!!busyScene || imgRunning}
                              onClick={() => ejecutarEscena(idx, "imagen")}
                              className="btn-primary !px-3 !py-1.5 text-xs"
                            >
                              {busyScene === `${idx}-imagen` || imgRunning ? (
                                <Loader2 size={13} className="animate-spin" />
                              ) : (
                                <Sparkles size={13} />
                              )}
                              {previewImgUrl ? "Regenerar" : `Generar (${free ? "gratis" : `${imgCost} cr.`})`}
                            </button>
                          </div>

                          {imgRunning && (
                            <p className="flex items-center gap-2 text-xs text-brand-2">
                              <Loader2 size={13} className="animate-spin" /> Generando imagen inicial…
                            </p>
                          )}
                          {imgGen?.status === "failed" && (
                            <p className="text-xs text-red-400">{imgGen.error || "Falló la generación de la imagen."}</p>
                          )}
                          {previewImgUrl && (
                            <div className="space-y-1.5">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={previewImgUrl}
                                alt={`Escena ${escena.numero}`}
                                className="max-h-72 w-full rounded-lg border border-line object-contain bg-black/40"
                              />
                              <p className="text-[11px] text-emerald-400">
                                ✓ Imagen lista. Si te convence, anima esta escena a la derecha →
                              </p>
                            </div>
                          )}
                        </div>

                        {/* Bloque B: Animar video */}
                        <div className="space-y-3 rounded-xl border border-line bg-panel-2 p-3.5">
                          <div className="flex items-center justify-between">
                            <span className="flex items-center gap-1.5 text-xs font-semibold">
                              <Film size={14} className="text-brand-2" /> Paso B · Video de la escena
                            </span>
                            {previewImgUrl && (
                              <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-mute">
                                <input
                                  type="checkbox"
                                  checked={opts.usarImagen}
                                  onChange={(e) => setOpt({ usarImagen: e.target.checked })}
                                />
                                Usar imagen inicial
                              </label>
                            )}
                          </div>

                          <textarea
                            rows={4}
                            value={escena.prompt_video}
                            onChange={(e) => updateEscena({ prompt_video: e.target.value })}
                            className="input text-xs"
                          />

                          <div className="grid grid-cols-2 gap-2">
                            <select
                              value={opts.videoModel}
                              onChange={(e) => {
                                const m = getModel(e.target.value)!;
                                const dur = m.durations?.includes(opts.duration)
                                  ? opts.duration
                                  : m.durations
                                    ? Math.max(...m.durations)
                                    : 8;
                                const res = (m.resolutions?.includes(opts.resolution)
                                  ? opts.resolution
                                  : m.resolutions?.[0] || "720p") as Resolution;
                                setOpt({ videoModel: m.id, duration: dur, resolution: res });
                              }}
                              className="input !py-1.5 text-xs"
                            >
                              {videoModels.map((m) => (
                                <option key={m.id} value={m.id}>
                                  {m.name}
                                </option>
                              ))}
                            </select>
                            <div className="flex gap-1.5">
                              <select
                                value={opts.duration}
                                onChange={(e) => {
                                  const d = Number(e.target.value);
                                  setOpt({
                                    duration: d,
                                    resolution:
                                      vidModel.provider === "veo" && d !== 8 && opts.resolution === "1080p"
                                        ? "720p"
                                        : opts.resolution,
                                  });
                                }}
                                className="input !py-1.5 text-xs"
                              >
                                {(vidModel.durations || [8]).map((d) => (
                                  <option key={d} value={d}>
                                    {d} s
                                  </option>
                                ))}
                              </select>
                              <select
                                value={opts.resolution}
                                onChange={(e) => setOpt({ resolution: e.target.value as Resolution })}
                                className="input !py-1.5 text-xs"
                              >
                                {(vidModel.resolutions || ["720p"]).map((res) => (
                                  <option key={res} value={res} disabled={vidModel.provider === "veo" && res === "1080p" && opts.duration !== 8}>
                                    {res}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </div>

                          <button
                            type="button"
                            disabled={!!busyScene || vidRunning}
                            onClick={() => ejecutarEscena(idx, "video")}
                            className="btn-primary w-full justify-center !py-1.5 text-xs"
                          >
                            {busyScene === `${idx}-video` || vidRunning ? (
                              <Loader2 size={13} className="animate-spin" />
                            ) : (
                              <Film size={13} />
                            )}
                            {vidGen?.status === "done"
                              ? `Regenerar video (${free ? "gratis" : `${vidCost} cr.`})`
                              : `Animar escena (${free ? "gratis" : `${vidCost} cr.`})`}
                          </button>

                          {vidRunning && (
                            <p className="flex items-center gap-2 text-xs text-brand-2">
                              <Loader2 size={13} className="animate-spin" /> Generando video… puedes seguir editando otras escenas.
                            </p>
                          )}
                          {vidGen?.status === "failed" && (
                            <p className="text-xs text-red-400">{vidGen.error || "Falló la generación del video."}</p>
                          )}
                          {vidGen?.status === "done" && vidGen.url && (
                            <div className="space-y-2">
                              <div className="mx-auto max-w-[220px] overflow-hidden rounded-lg border border-line">
                                <div className={active.config.aspecto === "16:9" ? "aspect-video" : active.config.aspecto === "1:1" ? "aspect-square" : "aspect-[9/16]"}>
                                  <Reproductor src={vidGen.url} />
                                </div>
                              </div>
                              <div className="flex flex-wrap gap-1.5">
                                <a href={vidGen.url} download={`escena-${escena.numero}.mp4`} className="btn-ghost !px-2.5 !py-1 text-xs">
                                  <Download size={12} /> MP4
                                </a>
                                <EnviarAGranja
                                  etiqueta="Enviar a granja"
                                  className="!px-2.5 !py-1 text-xs"
                                  videos={[
                                    {
                                      nombre: `escena-${escena.numero}.mp4`,
                                      titulo: (escena.frase_hook || escena.titulo || active.titulo).slice(0, 120),
                                      obtener: () => blobDeUrl(vidGen.url!),
                                    },
                                  ]}
                                />
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    </section>
                  );
                })}
              </div>
            </>
          )}
        </main>
      </div>
    </div>
  );
}
