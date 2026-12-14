"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { CheckCircle2, Cloud, HardDrive, Loader2, RefreshCw, Send, X, XCircle } from "lucide-react";
import { MAX_TITULO, RED_CRM, repartir, type ModoReparto } from "@/app/lib/crm-core";
import { crmFetch, type Cuenta, type Espacio, type Persona } from "@/app/editar/revisar/tipos";
import { enviarVideo } from "@/app/editar/revisar/subir";
import TarjetaPro from "@/app/editar/revisar/TarjetaPro";
import { useCuenta } from "@/app/editar/CuentaContexto";
import {
  cargarPcsDisponibles,
  enviarVideoAPc,
  leerDestinosLocal,
  listarCarpetasPc,
  normalizarSubcarpeta,
  type DestinoPc,
  type PcDirecta,
} from "@/app/lib/pc-directa";

export interface VideoParaEnviar {
  nombre: string;
  /** Título sugerido (p. ej. el de la IA en multiclipping). Se puede cambiar; sin título no se envía. */
  titulo?: string;
  /** Devuelve el archivo (blob local o descarga de una URL firmada). */
  obtener: () => Promise<Blob>;
}

interface Props {
  videos: VideoParaEnviar[];
  etiqueta?: string;
  className?: string;
  /** Ícono del botón (por defecto, el avión de enviar). */
  icono?: React.ReactNode;
}

const LS_ESPACIO = "crm.espacio";

/** Blob de una URL (blob: local o firmada de la nube). */
export async function blobDeUrl(url: string): Promise<Blob> {
  const r = await fetch(url);
  if (!r.ok) throw new Error("El enlace del video venció. Recarga la página y vuelve a intentar.");
  return r.blob();
}

// Botón «Enviar a la granja» de cada herramienta de Editar: envía directo a una PC conectada (TrustFarm Desktop)
// o por la nube («Revisar y enviar», Pro).
export default function EnviarAGranja({ videos, etiqueta = "Enviar a la granja", className = "", icono }: Props) {
  const [abierto, setAbierto] = useState(false);
  if (!videos.length) return null;
  return (
    <>
      <button onClick={() => setAbierto(true)} className={`btn-primary ${className}`}>
        {icono ?? <Send size={15} />} {etiqueta}
      </button>
      {abierto && <Panel videos={videos} onClose={() => setAbierto(false)} />}
    </>
  );
}

interface Estado { i: number; pct: number; ok?: boolean; error?: string; detalle?: string }
type CanalEnvio = "pc" | "nube";

interface EnvioDirectoItem {
  video: number;
  pc: PcDirecta;
  subcarpeta: string;
  etiqueta: string;
}

function Panel({ videos, onClose }: { videos: VideoParaEnviar[]; onClose: () => void }) {
  const elegida = useCuenta();
  const [espacios, setEspacios] = useState<Espacio[] | null>(null);
  const [whatsapp, setWhatsapp] = useState("");
  const [espacio, setEspacio] = useState("");
  const [personas, setPersonas] = useState<Persona[]>([]);
  const [cuentas, setCuentas] = useState<Cuenta[]>([]);
  const [elegidas, setElegidas] = useState<string[]>([]);
  const [modo, setModo] = useState<ModoReparto>(videos.length > 1 ? "uno-por-cuenta" : "todos-a-todas");
  const [caption, setCaption] = useState("");
  const [titulos, setTitulos] = useState<string[]>(() => videos.map((v) => v.titulo?.trim() ?? ""));
  const [tituloTodos, setTituloTodos] = useState("");
  const faltanTitulos = titulos.filter((t) => !t.trim()).length;
  const [aprobar, setAprobar] = useState(true);
  const [estados, setEstados] = useState<Estado[] | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [pcs, setPcs] = useState<PcDirecta[] | null>(null);
  const [destinosLocal, setDestinosLocal] = useState<Record<string, DestinoPc>>({});
  const [canal, setCanal] = useState<CanalEnvio>("nube");
  const [pcSeleccionada, setPcSeleccionada] = useState("");
  const [subcarpetaManual, setSubcarpetaManual] = useState(() => (elegida.cuenta ? `@${elegida.cuenta.handle}` : ""));
  const [carpetasPc, setCarpetasPc] = useState<string[]>([]);

  useEffect(() => {
    setDestinosLocal(leerDestinosLocal());
    cargarPcsDisponibles().then(({ pcs: lista }) => {
      setPcs(lista);
      if (lista.length > 0) {
        const destCuenta = elegida.cuenta
          ? elegida.plantilla?.destinoPc ?? leerDestinosLocal()[elegida.cuenta.id]
          : undefined;
        const pcInicial = lista.find((p) => p.id === destCuenta?.pcId) ?? lista[0];
        setPcSeleccionada(pcInicial.id);
        if (destCuenta?.subcarpeta) setSubcarpetaManual(destCuenta.subcarpeta);
        setCanal("pc");
      }
    });
    fetch("/api/crm/espacios", { cache: "no-store" }).then(async (r) => {
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setEspacios([]); return; }
      const lista = (d.espacios ?? []) as Espacio[];
      setWhatsapp(d.whatsapp ?? "");
      setEspacios(lista);
      const guardado = localStorage.getItem(LS_ESPACIO);
      setEspacio((lista.find((e) => e.owner === elegida.espacio) ?? lista.find((e) => e.owner === guardado) ?? lista.find((e) => e.rol === "editor") ?? lista[0])?.owner ?? "");
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const pc = pcs?.find((p) => p.id === pcSeleccionada);
    if (!pc) { setCarpetasPc([]); return; }
    listarCarpetasPc(pc).then(setCarpetasPc);
  }, [pcs, pcSeleccionada]);

  useEffect(() => {
    if (!espacio) return;
    crmFetch(espacio, "personas")
      .then((d) => {
        setPersonas(d.personas ?? []); setCuentas(d.cuentas ?? []);
        const a = elegida.activa;
        setElegidas(a && (d.cuentas ?? []).some((c: Cuenta) => c.id === a && c.persona_id) ? [a] : []);
      })
      .catch((e) => setError((e as Error).message));
  }, [espacio]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && !enviando && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose, enviando]);

  const conPersona = cuentas.filter((c) => c.persona_id);
  const elegidasObj = useMemo(() => conPersona.filter((c) => elegidas.includes(c.id)), [conPersona, elegidas]);
  const planNube = useMemo(() => repartir(videos.length, elegidasObj, modo), [videos.length, elegidasObj, modo]);
  const cuentaPorId = useMemo(() => new Map(cuentas.map((c) => [c.id, c])), [cuentas]);
  const pcPorId = useMemo(() => new Map((pcs ?? []).map((p) => [p.id, p])), [pcs]);
  const personaNombre = (id: string) => personas.find((p) => p.id === id)?.name ?? "";

  const planDirecto = useMemo<EnvioDirectoItem[]>(() => {
    if (!pcs?.length) return [];
    const pcDefault = pcPorId.get(pcSeleccionada) ?? pcs[0];
    if (!pcDefault) return [];
    if (elegidasObj.length > 0 && planNube.length > 0) {
      const items: EnvioDirectoItem[] = [];
      for (const e of planNube) {
        for (const cid of e.cuentas) {
          const c = cuentaPorId.get(cid);
          const dest = elegida.plantillaDe(cid).destinoPc ?? destinosLocal[cid];
          const pc = (dest && pcPorId.get(dest.pcId)) || pcDefault;
          const sub = normalizarSubcarpeta(dest?.subcarpeta || (c ? `@${c.handle}` : subcarpetaManual));
          items.push({
            video: e.video,
            pc,
            subcarpeta: sub,
            etiqueta: `${pc.nombre}${sub ? `/${sub}` : ""}`,
          });
        }
      }
      return items;
    }
    const sub = normalizarSubcarpeta(subcarpetaManual);
    return videos.map((_, idx) => ({
      video: idx,
      pc: pcDefault,
      subcarpeta: sub,
      etiqueta: `${pcDefault.nombre}${sub ? `/${sub}` : ""}`,
    }));
  }, [pcs, pcPorId, pcSeleccionada, elegidasObj.length, planNube, cuentaPorId, elegida, destinosLocal, subcarpetaManual, videos]);

  const toggle = (id: string) => setElegidas((e) => (e.includes(id) ? e.filter((x) => x !== id) : [...e, id]));
  const togglePersona = (pid: string) => {
    const ids = conPersona.filter((c) => c.persona_id === pid).map((c) => c.id);
    const todas = ids.every((id) => elegidas.includes(id));
    setElegidas((e) => (todas ? e.filter((x) => !ids.includes(x)) : [...new Set([...e, ...ids])]));
  };

  const enviar = async (soloIndices?: number[]) => {
    if (enviando) return;
    const esDirecto = canal === "pc";
    const total = esDirecto ? planDirecto.length : planNube.length;
    if (!total) return;
    if (!esDirecto && faltanTitulos) return;

    setEnviando(true);
    setError(null);
    if (!soloIndices) {
      setEstados(Array.from({ length: total }, (_, i) => ({ i, pct: 0 })));
    }
    const marcar = (i: number, p: Partial<Estado>) =>
      setEstados((s) => (s ?? []).map((x) => (x.i === i ? { ...x, ...p } : x)));
    const cache = new Map<number, Blob>();
    const indices = soloIndices ?? Array.from({ length: total }, (_, i) => i);

    for (const i of indices) {
      marcar(i, { pct: 0, ok: false, error: undefined });
      try {
        if (esDirecto) {
          const item = planDirecto[i];
          let blob = cache.get(item.video);
          if (!blob) { blob = await videos[item.video].obtener(); cache.set(item.video, blob); }
          const res = await enviarVideoAPc(item.pc, {
            blob,
            nombre: videos[item.video].nombre,
            subcarpeta: item.subcarpeta,
            titulo: titulos[item.video],
            caption,
            onPct: (pct) => marcar(i, { pct }),
          });
          marcar(i, { pct: 100, ok: true, detalle: `${item.pc.nombre}/${res.rutaRelativa}` });
        } else {
          const e = planNube[i];
          let blob = cache.get(e.video);
          if (!blob) { blob = await videos[e.video].obtener(); cache.set(e.video, blob); }
          await enviarVideo({
            espacio, archivo: blob, nombre: videos[e.video].nombre, titulo: titulos[e.video], personaId: e.persona, cuentas: e.cuentas,
            caption, aprobar, onPct: (pct) => marcar(i, { pct }),
          });
          marcar(i, { pct: 100, ok: true });
        }
      } catch (err) {
        marcar(i, { error: (err as Error).message });
      }
    }
    setEnviando(false);
  };

  const cargando = espacios === null || pcs === null;
  const tienePcs = (pcs?.length ?? 0) > 0;
  const tieneNube = (espacios?.length ?? 0) > 0;
  const totalEnvios = canal === "pc" ? planDirecto.length : planNube.length;
  const terminado = !!estados && !enviando;
  const okCount = estados?.filter((s) => s.ok).length ?? 0;
  const fallidos = (estados ?? []).filter((s) => !s.ok && s.error).map((s) => s.i);

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/80 backdrop-blur-sm" onClick={() => !enviando && onClose()}>
      <div className="mx-auto my-8 w-[min(760px,94vw)] rounded-2xl border border-line bg-panel p-5" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-lg font-bold"><Send size={18} className="text-brand-2" /> Enviar a la granja</h2>
          <button onClick={onClose} disabled={enviando} aria-label="Cerrar" className="rounded-lg p-2 text-mute hover:bg-panel-2 hover:text-ink"><X size={18} /></button>
        </div>
        <p className="mt-1 text-sm text-mute">
          {videos.length === 1 ? "1 video" : `${videos.length} videos`} · {canal === "pc" ? "se guardan directo en la carpeta de tu PC conectada (sin pasar por la nube)." : "elige las cuentas para enviar por la nube (TrustFarm Desktop)."}
        </p>

        {cargando ? (
          <p className="mt-6 text-sm text-mute"><Loader2 size={14} className="mr-2 inline animate-spin" />Cargando destinos…</p>
        ) : !tienePcs && !tieneNube ? (
          <div className="mt-4 space-y-4">
            <div className="rounded-xl border border-brand/30 bg-brand/5 p-4 text-sm">
              <p className="font-semibold">¿Quieres enviar directo a la carpeta de tu PC?</p>
              <p className="mt-1 text-xs text-mute">Conecta TrustFarm Desktop una sola vez y manda tus videos aprobados directo sin subirlos a la nube.</p>
              <Link href="/editar/pcs" className="btn-primary mt-3 inline-flex !py-1.5 text-xs">
                <HardDrive size={14} /> Conectar PC
              </Link>
            </div>
            <TarjetaPro whatsapp={whatsapp} editor={false} />
          </div>
        ) : (
          <div className="mt-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-2">
                {tienePcs && (
                  <button
                    type="button"
                    disabled={enviando}
                    onClick={() => { setCanal("pc"); setEstados(null); }}
                    className={`chip inline-flex items-center gap-1.5 ${canal === "pc" ? "chip-on" : ""}`}
                  >
                    <HardDrive size={13} /> Directo a PC ({pcs?.length})
                  </button>
                )}
                {tieneNube && (
                  <button
                    type="button"
                    disabled={enviando}
                    onClick={() => { setCanal("nube"); setEstados(null); }}
                    className={`chip inline-flex items-center gap-1.5 ${canal === "nube" ? "chip-on" : ""}`}
                  >
                    <Cloud size={13} /> Por la nube
                  </button>
                )}
              </div>
              <Link href="/editar/pcs" className="text-xs text-brand-2 hover:underline">
                {tienePcs ? "Gestionar PCs" : "Conectar PC directa"}
              </Link>
            </div>

            {canal === "pc" && tienePcs && (
              <div className="grid gap-3 rounded-xl border border-line bg-panel-2 p-3.5 sm:grid-cols-2">
                <label className="block text-xs text-mute">
                  PC destino
                  <select
                    value={pcSeleccionada}
                    onChange={(e) => setPcSeleccionada(e.target.value)}
                    disabled={enviando}
                    className="input mt-1 text-sm"
                  >
                    {pcs!.map((p) => (
                      <option key={p.id} value={p.id}>{p.nombre}</option>
                    ))}
                  </select>
                </label>
                <label className="block text-xs text-mute">
                  Subcarpeta (se crea si no existe)
                  <input
                    list="studio-direct-folders"
                    value={subcarpetaManual}
                    onChange={(e) => setSubcarpetaManual(e.target.value)}
                    disabled={enviando}
                    placeholder="Ej. @mi.cuenta (vacío = carpeta raíz)"
                    className="input mt-1 text-sm"
                  />
                  {carpetasPc.length > 0 && (
                    <datalist id="studio-direct-folders">
                      {carpetasPc.map((f) => <option key={f} value={f} />)}
                    </datalist>
                  )}
                </label>
              </div>
            )}

            {tieneNube && espacios!.length > 1 && (
              <label className="block text-xs text-mute">
                Granja
                <select value={espacio} onChange={(e) => { localStorage.setItem(LS_ESPACIO, e.target.value); setEspacio(e.target.value); }} disabled={enviando} className="input mt-1 text-sm">
                  {espacios!.map((e) => <option key={e.owner} value={e.owner}>{e.rol === "owner" ? "Mi granja" : `${e.nombre} (editor)`}</option>)}
                </select>
              </label>
            )}

            {tieneNube && personas.length > 0 && (
              <div>
                <p className="text-sm font-semibold">
                  Cuentas {canal === "pc" && <span className="text-xs font-normal text-mute">(opcional: usa la carpeta de cada cuenta elegida)</span>}
                </p>
                <div className="mt-2 max-h-60 space-y-3 overflow-y-auto rounded-xl border border-line p-3">
                  {personas.map((p) => {
                    const deP = conPersona.filter((c) => c.persona_id === p.id);
                    if (!deP.length) return null;
                    const todas = deP.every((c) => elegidas.includes(c.id));
                    return (
                      <div key={p.id}>
                        <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold">
                          <input type="checkbox" checked={todas} onChange={() => togglePersona(p.id)} disabled={enviando} /> {p.name}
                        </label>
                        <div className="mt-1.5 flex flex-wrap gap-1.5 pl-6">
                          {deP.map((c) => (
                            <button key={c.id} type="button" onClick={() => toggle(c.id)} disabled={enviando} className={`chip ${elegidas.includes(c.id) ? "chip-on" : ""}`}>
                              @{c.handle} · {RED_CRM[c.network]}
                            </button>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {videos.length > 1 && elegidasObj.length > 0 && (
              <div className="space-y-1.5 text-sm">
                <label className="flex cursor-pointer items-start gap-2">
                  <input type="radio" checked={modo === "uno-por-cuenta"} onChange={() => setModo("uno-por-cuenta")} disabled={enviando} className="mt-1" />
                  <span><b>Un video por cuenta</b> <span className="text-mute">— el 1.º a la 1.ª cuenta, el 2.º a la 2.ª… (ideal para variaciones)</span></span>
                </label>
                <label className="flex cursor-pointer items-start gap-2">
                  <input type="radio" checked={modo === "todos-a-todas"} onChange={() => setModo("todos-a-todas")} disabled={enviando} className="mt-1" />
                  <span><b>Todos los videos a todas las cuentas</b> <span className="text-mute">elegidas</span></span>
                </label>
              </div>
            )}

            <div>
              <p className="text-sm font-semibold">
                Título{videos.length > 1 ? " de cada video" : " del video"}{" "}
                <span className="text-xs font-normal text-mute">({canal === "pc" ? "opcional, se guarda en .txt si no pones caption" : "obligatorio"})</span>
              </p>
              {videos.length > 1 && (
                <div className="mt-2 flex gap-2">
                  <input value={tituloTodos} onChange={(e) => setTituloTodos(e.target.value)} disabled={enviando} maxLength={MAX_TITULO} placeholder="Mismo título para todos…" className="input text-sm" />
                  <button type="button" onClick={() => tituloTodos.trim() && setTitulos(videos.map(() => tituloTodos.trim()))} disabled={enviando || !tituloTodos.trim()} className="btn-ghost shrink-0 !py-1.5 text-xs">
                    Poner en todos
                  </button>
                </div>
              )}
              <div className={`mt-2 space-y-1.5 ${videos.length > 4 ? "max-h-56 overflow-y-auto pr-1" : ""}`}>
                {videos.map((v, i) => (
                  <label key={i} className="flex items-center gap-2 text-xs">
                    {videos.length > 1 && <span className="w-40 shrink-0 truncate text-mute" title={v.nombre}>{v.nombre}</span>}
                    <input value={titulos[i] ?? ""} onChange={(e) => setTitulos((t) => t.map((x, k) => (k === i ? e.target.value : x)))} disabled={enviando}
                      maxLength={MAX_TITULO} placeholder="Escribe el título del video" aria-label={`Título de ${v.nombre}`}
                      className={`input text-sm ${canal === "nube" && !titulos[i]?.trim() ? "!border-amber-500/60" : ""}`} />
                  </label>
                ))}
              </div>
            </div>

            <label className="block text-xs text-mute">
              Caption (se guarda junto al video en .txt)
              <textarea value={caption} onChange={(e) => setCaption(e.target.value)} disabled={enviando} rows={3} maxLength={2200} placeholder="Texto + #hashtags" className="input mt-1 text-sm" />
            </label>

            {canal === "nube" && (
              <label className="flex cursor-pointer items-center gap-2 text-sm">
                <input type="checkbox" checked={aprobar} onChange={(e) => setAprobar(e.target.checked)} disabled={enviando} />
                Aprobar y enviar ya <span className="text-mute">(si lo quitas, queda en revisión para verlo antes)</span>
              </label>
            )}

            {totalEnvios > 0 && (
              <div className="rounded-xl border border-line bg-panel-2 p-3 text-xs">
                <p className="mb-1.5 font-semibold">{totalEnvios} envío{totalEnvios === 1 ? "" : "s"}:</p>
                <ul className="max-h-48 space-y-1 overflow-y-auto">
                  {canal === "pc"
                    ? planDirecto.map((item, i) => {
                        const st = estados?.[i];
                        return (
                          <li key={i} className="flex items-center gap-2">
                            {st?.ok ? <CheckCircle2 size={13} className="shrink-0 text-emerald-400" /> : st?.error ? <XCircle size={13} className="shrink-0 text-red-400" /> : st ? <Loader2 size={13} className="shrink-0 animate-spin text-mute" /> : <span className="w-[13px]" />}
                            <span className="truncate">
                              {videos[item.video].nombre} → {st?.detalle ?? item.etiqueta}
                            </span>
                            {st && !st.ok && !st.error && st.pct > 0 && <span className="ml-auto text-mute">{st.pct}%</span>}
                            {st?.error && <span className="ml-auto shrink-0 text-red-300">{st.error}</span>}
                          </li>
                        );
                      })
                    : planNube.map((e, i) => {
                        const st = estados?.[i];
                        return (
                          <li key={i} className="flex items-center gap-2">
                            {st?.ok ? <CheckCircle2 size={13} className="shrink-0 text-emerald-400" /> : st?.error ? <XCircle size={13} className="shrink-0 text-red-400" /> : st ? <Loader2 size={13} className="shrink-0 animate-spin text-mute" /> : <span className="w-[13px]" />}
                            <span className="truncate">
                              {videos[e.video].nombre} → {personaNombre(e.persona)}: {e.cuentas.map((id) => `@${cuentaPorId.get(id)?.handle ?? "?"}`).join(", ")}
                            </span>
                            {st && !st.ok && !st.error && st.pct > 0 && <span className="ml-auto text-mute">{st.pct}%</span>}
                            {st?.error && <span className="ml-auto shrink-0 text-red-300">{st.error}</span>}
                          </li>
                        );
                      })}
                </ul>
              </div>
            )}

            {error && <p className="rounded-lg border border-red-500/50 bg-red-500/5 p-2 text-sm text-red-300">{error}</p>}

            {terminado ? (
              <div className="flex flex-wrap items-center gap-3">
                <p className="text-sm text-emerald-400">
                  ✓ {okCount} de {totalEnvios} {canal === "pc" ? "guardado" : "enviado"}{totalEnvios === 1 ? "" : "s"}
                  {canal === "pc" ? " en la PC." : aprobar ? " a la granja." : " a revisión."}
                </p>
                {fallidos.length > 0 && (
                  <button type="button" onClick={() => enviar(fallidos)} className="btn-ghost text-sm">
                    <RefreshCw size={14} /> Reintentar ({fallidos.length})
                  </button>
                )}
                {canal === "nube" && <Link href="/editar/revisar" className="btn-ghost text-sm">Ver en Revisar y enviar</Link>}
                <button onClick={onClose} className="btn-primary text-sm">Listo</button>
              </div>
            ) : (
              <button
                onClick={() => enviar()}
                disabled={!totalEnvios || enviando || (canal === "nube" && !!faltanTitulos)}
                className="btn-primary"
              >
                {enviando ? <Loader2 size={15} className="animate-spin" /> : canal === "pc" ? <HardDrive size={15} /> : <Send size={15} />}
                {!totalEnvios
                  ? canal === "pc" ? "Conecta una PC primero" : "Elige al menos una cuenta"
                  : canal === "nube" && faltanTitulos
                    ? `Falta${faltanTitulos === 1 ? "" : "n"} ${faltanTitulos} título${faltanTitulos === 1 ? "" : "s"}`
                    : canal === "pc"
                      ? `Guardar ${totalEnvios} video${totalEnvios === 1 ? "" : "s"} en PC`
                      : `Enviar ${totalEnvios} video${totalEnvios === 1 ? "" : "s"}`}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
