"use client";

// Crear por cuenta: el editor sube sus clips, elige las cuentas y cada video sale con la plantilla de su cuenta
// (colores, zoom, velocidad, gancho con IA, subtítulos, marca de agua y caption). Se revisan como se ven en cada red,
// se quitan los que no sirven y el resto va a la PC de la granja (TrustFarm Desktop). Todo se edita en el navegador.

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckCircle2, Download, Loader2, Palette, RotateCcw, Save, Send, Sparkles, Trash2, Wand2, X, XCircle } from "lucide-react";
import { mostrarResultados } from "@/app/editar/mostrarResultados";
import ToolHeader, { ErrorBox } from "@/app/editar/ToolHeader";
import VideoPicker from "@/app/editar/VideoPicker";
import { useEditar } from "@/app/editar/EditarContexto";
import { useCuenta } from "@/app/editar/CuentaContexto";
import TarjetaPro from "@/app/editar/revisar/TarjetaPro";
import Telefono from "@/app/editar/revisar/Telefono";
import { enviarVideo } from "@/app/editar/revisar/subir";
import { crmFetch, type Cuenta, type Espacio, type Persona } from "@/app/editar/revisar/tipos";
import { FormPlantilla } from "@/app/editar/por-cuenta/EditorPlantilla";
import { Puntos } from "@/app/editar/por-cuenta/Muestra";
import { MAX_AUDIO_BYTES } from "@/app/lib/editar";
import { RED_CRM } from "@/app/lib/crm-core";
import { GANCHOS_POR_LOTE, hooksCost } from "@/app/lib/granja";
import {
  assDePlantilla, captionFinal, clipDeCuenta, getLook, plantillaPorDefecto, type Plantilla,
} from "@/app/lib/plantillas";
import {
  cargarPcsDisponibles, enviarVideoAPc, leerDestinosLocal, type DestinoPc, type PcDirecta,
} from "@/app/lib/pc-directa";
import {
  extractAudioMp3, fmtMB, getVideoInfo, loadEngine, mountFont, onProgress, renderVariation, resetEngine, safeDelete,
  writeInput, type SubSegment, type SubWord,
} from "@/app/lib/video";

const MAX_FILE_MB = 200;
const LS_ESPACIO = "crm.espacio";

interface Resultado {
  cuentaId: string;
  clip: string;
  url: string;
  blob: Blob;
  caption: string;
  /** Título del video (obligatorio para enviarlo). */
  titulo: string;
  gancho: string;
  incluir: boolean;
  envio?: { pct: number; ok?: boolean; error?: string; detalle?: string };
}

interface Gancho { hook: string; caption: string }

export default function PorCuenta({ subsCost }: { subsCost: number }) {
  const router = useRouter();
  const [files, setFiles] = useState<File[]>([]);
  const [espacios, setEspacios] = useState<Espacio[] | null>(null);
  const [whatsapp, setWhatsapp] = useState("");
  const [espacio, setEspacio] = useState("");
  const [personas, setPersonas] = useState<Persona[]>([]);
  const [cuentas, setCuentas] = useState<Cuenta[]>([]);
  const [plantillas, setPlantillas] = useState<Record<string, Plantilla>>({});
  const [faltaSql, setFaltaSql] = useState(false);
  const [elegidas, setElegidas] = useState<string[]>([]);
  const [tema, setTema] = useState("");
  // Cuenta elegida arriba: sus ajustes (plantilla) se ven abiertos y se pueden cambiar para este video.
  const [activa, setActiva] = useState("");
  const [ajustes, setAjustes] = useState<Record<string, Plantilla>>({});
  const [guardando, setGuardando] = useState(false);
  const [guardado, setGuardado] = useState(false);
  const [running, setRunning] = useState(false);
  const [status, setStatus] = useState("");
  const [pct, setPct] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [resultados, setResultados] = useState<Resultado[]>([]);
  const [aprobar, setAprobar] = useState(true);
  const [enviando, setEnviando] = useState(false);
  const [pcs, setPcs] = useState<PcDirecta[]>([]);
  const [destinosLocal, setDestinosLocal] = useState<Record<string, DestinoPc>>({});
  const cancelRef = useRef(false);
  const resRef = useRef(resultados);
  resRef.current = resultados;

  // Clip de muestra para ver los colores de cada plantilla sobre un video real.
  const muestra = useMemo(() => (files[0] ? URL.createObjectURL(files[0]) : null), [files]);
  useEffect(() => () => { if (muestra) URL.revokeObjectURL(muestra); }, [muestra]);
  useEffect(() => () => resRef.current.forEach((r) => URL.revokeObjectURL(r.url)), []);

  const addFiles = (incoming: File[]) => {
    setError(null);
    setFiles((prev) => {
      const names = new Set(prev.map((f) => f.name));
      return [...prev, ...incoming.filter((f) => !names.has(f.name))];
    });
  };
  const { tomar } = useEditar();
  useEffect(() => {
    const f = tomar();
    if (f.length) addFiles(f);
    setDestinosLocal(leerDestinosLocal());
    cargarPcsDisponibles().then(({ pcs: lista }) => setPcs(lista));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    fetch("/api/crm/espacios", { cache: "no-store" }).then(async (r) => {
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setError(d.error || "No se pudo cargar tu granja."); setEspacios([]); return; }
      const lista = (d.espacios ?? []) as Espacio[];
      setWhatsapp(d.whatsapp ?? "");
      setEspacios(lista);
      const guardado = localStorage.getItem(LS_ESPACIO);
      setEspacio((lista.find((e) => e.owner === guardado) ?? lista.find((e) => e.rol === "editor") ?? lista[0])?.owner ?? "");
    });
  }, []);

  useEffect(() => {
    if (!espacio) return;
    setElegidas([]); setActiva(""); setAjustes({});
    Promise.all([crmFetch(espacio, "personas"), crmFetch(espacio, "plantillas")])
      .then(([a, b]) => { setPersonas(a.personas ?? []); setCuentas(a.cuentas ?? []); setPlantillas(b.plantillas ?? {}); setFaltaSql(!!b.faltaSql); })
      .catch((e) => setError((e as Error).message));
  }, [espacio]);

  const guardadaDe = (id: string) => plantillas[id] ?? plantillaPorDefecto(id);
  /** Lo que se usa al crear: los cambios hechos aquí o, si no, la plantilla guardada de la cuenta. */
  const plantillaDe = (id: string) => ajustes[id] ?? guardadaDe(id);
  const conPersona = useMemo(() => {
    const orden = new Map(personas.map((p, i) => [p.id, i]));
    return cuentas.filter((c) => c.persona_id && orden.has(c.persona_id))
      .sort((a, b) => orden.get(a.persona_id!)! - orden.get(b.persona_id!)!);
  }, [cuentas, personas]);
  const lista = conPersona.filter((c) => elegidas.includes(c.id)).map((c, i) => ({ c, p: plantillaDe(c.id), clip: clipDeCuenta(i, files.length) }));
  const nGanchos = lista.filter((x) => x.p.gancho.activo).length;
  const clipsConSubs = new Set(lista.filter((x) => x.p.subtitulos.activo).map((x) => x.clip)).size;
  const costo = hooksCost(nGanchos) + clipsConSubs * subsCost;
  const personaNombre = (id: string | null) => personas.find((p) => p.id === id)?.name ?? "";
  const cuentaPorId = new Map(cuentas.map((c) => [c.id, c]));

  // La cuenta elegida en las otras herramientas de Editar llega elegida aquí (y al revés).
  const ctx = useCuenta();
  useEffect(() => {
    if (!activa && ctx.activa && ctx.espacio === espacio && cuentas.some((c) => c.id === ctx.activa)) elegirActiva(ctx.activa);
  }, [ctx.activa, ctx.espacio, espacio, cuentas]); // eslint-disable-line react-hooks/exhaustive-deps
  const elegirActiva = (id: string) => {
    setActiva(id); setGuardado(false);
    if (ctx.espacio === espacio) ctx.setActiva(id);
    if (id) setElegidas((e) => (e.includes(id) ? e : [...e, id]));
  };
  const cuentaActiva = cuentaPorId.get(activa) ?? null;
  const pActiva = activa ? plantillaDe(activa) : null;
  const cambiada = !!activa && !!ajustes[activa] && JSON.stringify(ajustes[activa]) !== JSON.stringify(guardadaDe(activa));
  const setPActiva = (f: Plantilla | ((x: Plantilla) => Plantilla)) => {
    setGuardado(false);
    setAjustes((a) => ({ ...a, [activa]: typeof f === "function" ? f(a[activa] ?? guardadaDe(activa)) : f }));
  };
  const guardarPlantilla = async () => {
    if (!activa || !pActiva) return;
    setGuardando(true); setError(null);
    try {
      const nueva = ctx.espacio === espacio
        ? await ctx.guardarPlantilla(activa, pActiva)
        : ((await crmFetch(espacio, "plantillas", { method: "PUT", json: { cuenta_id: activa, plantilla: pActiva } })).plantilla as Plantilla);
      setPlantillas((x) => ({ ...x, [activa]: nueva }));
      setAjustes((a) => { const { [activa]: _, ...resto } = a; return resto; });
      setGuardado(true);
    } catch (e) { setError((e as Error).message); } finally { setGuardando(false); }
  };

  const toggle = (id: string) => setElegidas((e) => (e.includes(id) ? e.filter((x) => x !== id) : [...e, id]));
  const togglePersona = (pid: string) => {
    const ids = conPersona.filter((c) => c.persona_id === pid).map((c) => c.id);
    const todas = ids.every((id) => elegidas.includes(id));
    setElegidas((e) => (todas ? e.filter((x) => !ids.includes(x)) : [...new Set([...e, ...ids])]));
  };

  /** Ganchos y captions con IA, agrupados por tono e idioma de cada cuenta. */
  const pedirGanchos = async (items: typeof lista): Promise<Map<string, Gancho>> => {
    const out = new Map<string, Gancho>();
    const grupos = new Map<string, typeof lista>();
    for (const x of items) {
      const k = `${x.p.gancho.tono}|${x.p.gancho.idioma}`;
      grupos.set(k, [...(grupos.get(k) ?? []), x]);
    }
    for (const g of grupos.values()) {
      for (let i = 0; i < g.length; i += GANCHOS_POR_LOTE) {
        const lote = g.slice(i, i + GANCHOS_POR_LOTE);
        const r = await fetch("/api/granja/ganchos", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            tema, idioma: lote[0].p.gancho.idioma, tono: lote[0].p.gancho.tono,
            slots: lote.map((x, k) => ({ id: `s${k}`, handle: x.c.handle, network: x.c.network, personaje: personaNombre(x.c.persona_id) })),
            evitar: [...out.values()].map((h) => h.hook),
          }),
        });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(`Ganchos: ${d.error || "la IA no respondió"}`);
        lote.forEach((x, k) => { const it = d.items?.[`s${k}`]; if (it?.hook) out.set(x.c.id, { hook: it.hook, caption: it.caption ?? "" }); });
      }
    }
    return out;
  };

  const crear = async () => {
    if (!files.length || !lista.length || running) return;
    if (nGanchos && tema.trim().length < 3) { setError("Escribe de qué trata el video: la IA lo usa para escribir los ganchos."); return; }
    resultados.forEach((r) => URL.revokeObjectURL(r.url));
    setResultados([]); setRunning(true); setError(null); setPct(0);
    cancelRef.current = false;
    const total = lista.length;
    let done = 0;
    let ratio = 0;
    let cobrado = false;
    const off = onProgress((r) => { ratio = r; });
    const tick = setInterval(() => setPct(Math.round(((done + ratio) / total) * 100)), 400);
    try {
      let ganchos = new Map<string, Gancho>();
      if (nGanchos) {
        setStatus(`Escribiendo ${nGanchos} gancho${nGanchos === 1 ? "" : "s"} con IA…`);
        cobrado = true;
        ganchos = await pedirGanchos(lista.filter((x) => x.p.gancho.activo));
      }
      const { ffmpeg } = await loadEngine(setStatus);
      if (lista.some((x) => x.p.gancho.activo || x.p.subtitulos.activo || x.p.marca.activo)) await mountFont(ffmpeg);
      let subsOk = true;

      for (let ci = 0; ci < files.length && !cancelRef.current; ci++) {
        const deClip = lista.filter((x) => x.clip === ci);
        if (!deClip.length) continue;
        const file = files[ci];
        setStatus(`Cargando «${file.name}»…`);
        await writeInput(ffmpeg, "in.mp4", file);
        const info = await getVideoInfo(file);

        let words: SubWord[] = [], segments: SubSegment[] = [];
        if (subsOk && deClip.some((x) => x.p.subtitulos.activo)) {
          setStatus(`Transcribiendo «${file.name}» para los subtítulos…`);
          const audio = await extractAudioMp3(ffmpeg);
          if (audio && audio.size > MAX_AUDIO_BYTES) {
            setError(`«${file.name}» es muy largo para transcribir: sale sin subtítulos.`);
          } else if (audio) {
            cobrado = true;
            const fd = new FormData();
            fd.append("audio", new File([audio], "audio.mp3", { type: "audio/mpeg" }));
            const res = await fetch("/api/editar/transcribir", { method: "POST", body: fd });
            const d = await res.json().catch(() => ({}));
            if (res.ok) { words = d.words || []; segments = d.segments || []; }
            else {
              setError(`Subtítulos: ${d.error || "no se pudo transcribir"}. Esos videos salen sin subtítulos.`);
              if (res.status === 402) subsOk = false;
            }
          }
        }

        for (const x of deClip) {
          if (cancelRef.current) break;
          ratio = 0;
          setStatus(`Video ${done + 1}/${total} · @${x.c.handle} (${RED_CRM[x.c.network]})`);
          const g = ganchos.get(x.c.id);
          const ass = assDePlantilla(info.w, info.h, x.p, { words, segments, gancho: g?.hook, handle: x.c.handle });
          if (ass) await writeInput(ffmpeg, "sub.ass", ass);
          const blob = await renderVariation(ffmpeg, {
            profile: getLook(x.p.look).perfil, zoom: x.p.zoom, speed: x.p.velocidad, assPath: ass ? "sub.ass" : undefined,
          });
          await safeDelete(ffmpeg, "sub.ass");
          const r: Resultado = {
            cuentaId: x.c.id, clip: file.name, url: URL.createObjectURL(blob), blob,
            caption: captionFinal(x.p, g?.caption), titulo: g?.hook ?? "", gancho: g?.hook ?? "", incluir: true,
          };
          done++;
          setResultados((prev) => [...prev, r]);
        }
        await safeDelete(ffmpeg, "in.mp4");
      }
      setStatus(cancelRef.current ? "Cancelado: se conservan los videos ya hechos." : "¡Listo! Revisa cada video y envía los que sirvan.");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setStatus("");
      resetEngine();
    } finally {
      off();
      clearInterval(tick);
      setPct((p) => (cancelRef.current ? p : 100));
      setRunning(false);
      if (cobrado) router.refresh();
    }
  };

  const cambiar = (i: number, p: Partial<Resultado>) => setResultados((rs) => rs.map((r, k) => (k === i ? { ...r, ...p } : r)));
  const aEnviar = resultados.filter((r) => r.incluir && !r.envio?.ok);
  const sinTitulo = aEnviar.filter((r) => !r.titulo.trim()).length;

  const enviar = async () => {
    if (!aEnviar.length || enviando || sinTitulo) return;
    setEnviando(true); setError(null);
    const pcPorId = new Map(pcs.map((p) => [p.id, p]));
    for (let i = 0; i < resultados.length; i++) {
      const r = resRef.current[i];
      const c = cuentaPorId.get(r.cuentaId);
      if (!r.incluir || r.envio?.ok || !c?.persona_id) continue;
      cambiar(i, { envio: { pct: 0 } });
      try {
        const dest = plantillas[c.id]?.destinoPc ?? destinosLocal[c.id];
        const pc = dest ? pcPorId.get(dest.pcId) : undefined;
        const nombreArchivo = `${c.handle}_${r.clip.replace(/\.[^.]+$/, "")}.mp4`;
        if (pc) {
          const res = await enviarVideoAPc(pc, {
            blob: r.blob,
            nombre: nombreArchivo,
            subcarpeta: dest?.subcarpeta || `@${c.handle}`,
            titulo: r.titulo,
            caption: r.caption,
            onPct: (pct) => cambiar(i, { envio: { pct } }),
          });
          cambiar(i, { envio: { pct: 100, ok: true, detalle: `${pc.nombre}/${res.rutaRelativa}` } });
        } else {
          await enviarVideo({
            espacio, archivo: r.blob, nombre: nombreArchivo, personaId: c.persona_id,
            cuentas: [c.id], titulo: r.titulo, caption: r.caption, aprobar, onPct: (pct) => cambiar(i, { envio: { pct } }),
          });
          cambiar(i, { envio: { pct: 100, ok: true } });
        }
      } catch (e) {
        cambiar(i, { envio: { pct: 0, error: (e as Error).message } });
      }
    }
    setEnviando(false);
  };

  const limpiar = () => {
    resultados.forEach((r) => URL.revokeObjectURL(r.url));
    setResultados([]); setStatus(""); setPct(0);
  };

  const enviados = resultados.filter((r) => r.envio?.ok).length;

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <ToolHeader
        icon={<Wand2 size={20} />}
        title="Crear por cuenta"
        subtitle="Elige la cuenta y ya salen sus ajustes (colores, gancho, subtítulos y caption); cámbialos si quieres. Sube tus clips, revisa cómo se ve en cada red y envía a la granja."
      />

      {resultados.length > 0 && (
        <div ref={mostrarResultados} className="card mb-6 scroll-mt-24 space-y-4 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="flex items-center gap-2 font-semibold">
              <CheckCircle2 size={17} className="text-emerald-400" /> {resultados.length} videos · así se ven en cada red
            </p>
            {!running && !enviando && <button onClick={limpiar} className="btn-ghost !py-2 text-xs"><Trash2 size={14} /> Limpiar</button>}
          </div>
          <p className="text-xs text-mute">Desmarca los que no quieras enviar. Puedes corregir el caption antes de enviarlo.</p>

          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {resultados.map((r, i) => {
              const c = cuentaPorId.get(r.cuentaId);
              if (!c) return null;
              return (
                <div key={`${r.cuentaId}-${i}`} className={`space-y-2 rounded-2xl border p-3 transition ${r.incluir ? "border-line" : "border-line opacity-45"}`}>
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <label className="flex min-w-0 cursor-pointer items-center gap-2">
                      <input type="checkbox" checked={r.incluir} disabled={enviando || !!r.envio?.ok} onChange={(e) => cambiar(i, { incluir: e.target.checked })} className="h-4 w-4 accent-cyan-400" />
                      <span className="truncate font-semibold">@{c.handle}</span>
                    </label>
                    <span className="shrink-0 text-[11px] text-mute">{personaNombre(c.persona_id)} · {RED_CRM[c.network]}</span>
                  </div>
                  <Telefono red={c.network} src={r.url} handle={c.handle} caption={r.caption} zonas={false} />
                  <input value={r.titulo} onChange={(e) => cambiar(i, { titulo: e.target.value })} disabled={enviando || !!r.envio?.ok} maxLength={120}
                    placeholder="Título del video (obligatorio)" aria-label="Título" className={`input text-xs ${r.incluir && !r.titulo.trim() ? "!border-amber-500/60" : ""}`} />
                  <textarea value={r.caption} onChange={(e) => cambiar(i, { caption: e.target.value })} disabled={enviando || !!r.envio?.ok} rows={3} maxLength={2200} className="input text-xs" aria-label="Caption" />
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="truncate text-mute">{r.clip}</span>
                    {r.envio?.ok ? (
                      <span className="flex items-center gap-1 text-emerald-400" title={r.envio.detalle}>
                        <CheckCircle2 size={13} /> {r.envio.detalle ? "Guardado en PC" : "Enviado"}
                      </span>
                    ) : r.envio?.error ? (
                      <span className="flex items-center gap-1 text-red-400" title={r.envio.error}><XCircle size={13} /> {r.envio.error.slice(0, 40)}</span>
                    ) : r.envio ? (
                      <span className="text-brand-2">Subiendo {r.envio.pct}%</span>
                    ) : (
                      <a href={r.url} download={`${c.handle}.mp4`} className="flex items-center gap-1 text-mute hover:text-ink"><Download size={13} /> Descargar</a>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
            <label className="flex cursor-pointer items-center gap-2 text-sm">
              <input type="checkbox" checked={aprobar} onChange={(e) => setAprobar(e.target.checked)} disabled={enviando} className="h-4 w-4 accent-cyan-400" />
              Aprobar y enviar ya <span className="text-xs text-mute">(si no, quedan en revisión)</span>
            </label>
            <div className="flex items-center gap-3">
              {enviados > 0 && <Link href="/editar/revisar" className="text-xs text-brand-2 hover:underline">Ver en Enviados y revisión</Link>}
              <button onClick={enviar} disabled={!aEnviar.length || enviando || running || !!sinTitulo} className="btn-primary">
                {enviando ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
                {aEnviar.length && sinTitulo ? `Falta${sinTitulo === 1 ? "" : "n"} ${sinTitulo} título${sinTitulo === 1 ? "" : "s"}` : aEnviar.length ? `Enviar ${aEnviar.length} a la granja` : enviados ? "Todo enviado" : "Elige al menos uno"}
              </button>
            </div>
          </div>
        </div>
      )}

      {espacios === null ? (
        <p className="text-sm text-mute"><Loader2 size={14} className="mr-2 inline animate-spin" />Cargando tu granja…</p>
      ) : !espacios.length ? (
        <TarjetaPro whatsapp={whatsapp} editor={false} />
      ) : (
        <>
          {/* Cuenta arriba: al elegirla se abren sus ajustes ya cargados con su plantilla. */}
          <div className="card mb-4 space-y-4 p-5">
            <div className="flex flex-wrap items-end gap-3">
              <label className="min-w-[260px] flex-1 text-sm">
                <span className="font-semibold">Cuenta</span>
                <select value={activa} onChange={(e) => elegirActiva(e.target.value)} disabled={running} className="input mt-1.5 text-sm">
                  <option value="">{conPersona.length ? "Elige una cuenta…" : "Aún no hay cuentas agregadas"}</option>
                  {personas.map((p) => {
                    const deP = conPersona.filter((c) => c.persona_id === p.id);
                    return deP.length ? (
                      <optgroup key={p.id} label={p.name}>
                        {deP.map((c) => <option key={c.id} value={c.id}>@{c.handle} · {RED_CRM[c.network]}</option>)}
                      </optgroup>
                    ) : null;
                  })}
                </select>
              </label>
              {espacios.length > 1 && (
                <label className="text-sm">
                  <span className="font-semibold">Granja</span>
                  <select value={espacio} onChange={(e) => { localStorage.setItem(LS_ESPACIO, e.target.value); setEspacio(e.target.value); }} disabled={running} className="input mt-1.5 !w-auto text-sm">
                    {espacios.map((e) => <option key={e.owner} value={e.owner}>{e.rol === "owner" ? "Mi granja" : `${e.nombre} (editor)`}</option>)}
                  </select>
                </label>
              )}
            </div>

            {!conPersona.length && (
              <p className="text-sm text-mute">Agrega las cuentas en <Link href="/editar/revisar?s=personas" className="text-brand-2 hover:underline">Personas y cuentas</Link> y aparecen aquí.</p>
            )}

            {faltaSql && (
              <p className="rounded-lg border border-amber-400/40 bg-amber-400/10 p-3 text-xs text-amber-200">
                Las plantillas aún no se pueden guardar (falta activar la base de datos). Mientras, cada cuenta usa su plantilla de fábrica.
              </p>
            )}

            {cuentaActiva && pActiva && (
              <div className="space-y-4 border-t border-line pt-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="flex items-center gap-2 text-sm font-semibold">
                    <Palette size={15} className="text-brand-2" /> Ajustes de @{cuentaActiva.handle}
                    <span className="font-normal text-mute">· {cambiada ? "con cambios solo para este video" : "su plantilla"}</span>
                  </p>
                  <div className="flex items-center gap-2">
                    {cambiada && (
                      <button onClick={() => setAjustes((a) => { const { [activa]: _, ...r } = a; return r; })} disabled={running || guardando} className="btn-ghost !py-1.5 text-xs">
                        <RotateCcw size={13} /> Deshacer cambios
                      </button>
                    )}
                    <button onClick={guardarPlantilla} disabled={running || guardando || !cambiada || faltaSql} className="btn-ghost !py-1.5 text-xs">
                      {guardando ? <Loader2 size={13} className="animate-spin" /> : guardado ? <CheckCircle2 size={13} className="text-emerald-400" /> : <Save size={13} />}
                      {guardado ? "Guardada" : "Guardar como su plantilla"}
                    </button>
                  </div>
                </div>
                <FormPlantilla p={pActiva} setP={setPActiva} cuenta={cuentaActiva} muestra={muestra} />
              </div>
            )}
          </div>

          <VideoPicker
            multiple maxMB={MAX_FILE_MB} disabled={running} onFiles={addFiles} onError={setError}
            title="Arrastra tus clips aquí o haz clic para elegirlos"
            hint={`MP4, MOV o WebM · máx. ${MAX_FILE_MB} MB por clip · con varios clips, se reparten entre las cuentas`}
          />

          {files.length > 0 && (
            <ul className="card mt-3 divide-y divide-line px-5 py-1">
              {files.map((f, i) => (
                <li key={f.name} className="flex items-center justify-between gap-3 py-2 text-sm">
                  <span className="truncate"><span className="mr-2 text-xs text-mute">Clip {i + 1}</span>{f.name}</span>
                  <span className="flex shrink-0 items-center gap-3 text-xs text-mute">
                    {fmtMB(f.size)}
                    {!running && <button onClick={() => setFiles((p) => p.filter((x) => x.name !== f.name))} aria-label="Quitar" className="hover:text-red-400"><X size={15} /></button>}
                  </span>
                </li>
              ))}
            </ul>
          )}

          <div className="card mt-4 space-y-5 p-5">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="text-sm font-semibold">Crear para estas cuentas</p>
                <p className="text-xs text-mute">Cada una sale con sus ajustes. Toca <Palette size={11} className="inline" /> para ver y cambiar los de una cuenta arriba.</p>
              </div>
            </div>

            {!conPersona.length ? null : (
              <div className="max-h-96 space-y-3 overflow-y-auto rounded-xl border border-line p-3">
                {personas.map((p) => {
                  const deP = conPersona.filter((c) => c.persona_id === p.id);
                  if (!deP.length) return null;
                  const todas = deP.every((c) => elegidas.includes(c.id));
                  return (
                    <div key={p.id}>
                      <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold">
                        <input type="checkbox" checked={todas} onChange={() => togglePersona(p.id)} disabled={running} /> {p.name}
                      </label>
                      <div className="mt-1.5 flex flex-wrap gap-1.5 pl-6">
                        {deP.map((c) => {
                          const on = elegidas.includes(c.id);
                          return (
                            <span key={c.id} className={`inline-flex items-center whitespace-nowrap rounded-lg border text-xs transition ${on ? "border-brand bg-brand/15 text-ink" : "border-line text-mute hover:text-ink"} ${activa === c.id ? "ring-1 ring-brand-2" : ""}`}>
                              <button onClick={() => toggle(c.id)} disabled={running} className="flex items-center gap-1.5 py-1.5 pr-2 pl-2.5">
                                <Puntos p={plantillaDe(c.id)} /> @{c.handle} <span className="text-mute">· {RED_CRM[c.network]}</span>
                              </button>
                              <button onClick={() => { elegirActiva(c.id); window.scrollTo({ top: 0, behavior: "smooth" }); }} disabled={running} aria-label={`Ajustes de @${c.handle}`} title="Ver y cambiar sus ajustes" className="self-stretch border-l border-line px-2 text-mute hover:text-brand-2">
                                <Palette size={13} />
                              </button>
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {nGanchos > 0 && (
              <label className="block text-sm">
                <span className="font-semibold">¿De qué trata el video?</span>
                <span className="block text-xs text-mute">La IA lo usa para escribir un gancho distinto para cada una de las {nGanchos} cuenta{nGanchos === 1 ? "" : "s"} con gancho.</span>
                <input value={tema} onChange={(e) => setTema(e.target.value)} maxLength={600} disabled={running} placeholder="Ej.: rutina de 10 minutos para bajar de peso en casa" className="input mt-2" />
              </label>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
              <p className="text-sm">
                {lista.length} video{lista.length === 1 ? "" : "s"}
                {files.length > 1 && lista.length > 0 && <span className="text-mute"> · {files.length} clips repartidos</span>} ·{" "}
                {costo ? <span className="font-semibold text-brand-2">{costo} créditos</span> : <span className="font-semibold text-emerald-400">Gratis</span>}
              </p>
              {!running ? (
                <button onClick={crear} disabled={!files.length || !lista.length} className="btn-primary">
                  <Sparkles size={16} /> Crear {lista.length || ""} video{lista.length === 1 ? "" : "s"}
                </button>
              ) : (
                <button onClick={() => { cancelRef.current = true; setStatus("Cancelando al terminar el video en curso…"); }} className="btn-ghost text-red-400">
                  <X size={15} /> Cancelar
                </button>
              )}
            </div>
            {!files.length && <p className="text-xs text-mute">Primero sube uno o más clips.</p>}
          </div>
        </>
      )}

      {(running || status) && (
        <div className="card mt-4 p-5">
          <div className="mb-3 flex items-center gap-2 text-sm">
            {running && <Loader2 size={15} className="animate-spin text-brand-2" />}
            <span className="flex-1">{status}</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-panel-2">
            <div className="h-full bg-gradient-to-r from-brand to-brand-2 transition-all" style={{ width: `${pct}%` }} />
          </div>
          <p className="mt-1 text-right text-xs text-mute">{pct}% · se procesa en tu computadora, deja esta pestaña abierta</p>
        </div>
      )}

      {error && <div className="mt-4"><ErrorBox msg={error} onClose={() => setError(null)} /></div>}
    </div>
  );
}
