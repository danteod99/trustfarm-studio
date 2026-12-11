"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { CheckCircle2, Loader2, Send, X, XCircle } from "lucide-react";
import { MAX_TITULO, RED_CRM, repartir, type ModoReparto } from "@/app/lib/crm-core";
import { crmFetch, type Cuenta, type Espacio, type Persona } from "@/app/editar/revisar/tipos";
import { enviarVideo } from "@/app/editar/revisar/subir";
import TarjetaPro from "@/app/editar/revisar/TarjetaPro";
import { useCuenta } from "@/app/editar/CuentaContexto";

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

// Botón «Enviar a la granja» de cada herramienta de Editar: el editor elige para qué cuentas hizo los videos y se
// envían a la PC de la granja (TrustFarm Desktop) por «Revisar y enviar». Requiere Pro (del dueño de la granja).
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

interface Estado { i: number; pct: number; ok?: boolean; error?: string }

function Panel({ videos, onClose }: { videos: VideoParaEnviar[]; onClose: () => void }) {
  // La cuenta elegida arriba en Editar ya viene marcada.
  const elegida = useCuenta();
  const [espacios, setEspacios] = useState<Espacio[] | null>(null);
  const [whatsapp, setWhatsapp] = useState("");
  const [espacio, setEspacio] = useState("");
  const [personas, setPersonas] = useState<Persona[]>([]);
  const [cuentas, setCuentas] = useState<Cuenta[]>([]);
  const [elegidas, setElegidas] = useState<string[]>([]);
  const [modo, setModo] = useState<ModoReparto>(videos.length > 1 ? "uno-por-cuenta" : "todos-a-todas");
  const [caption, setCaption] = useState("");
  // Todo video lleva título: uno por video (vienen sugeridos si la herramienta los tiene).
  const [titulos, setTitulos] = useState<string[]>(() => videos.map((v) => v.titulo?.trim() ?? ""));
  const [tituloTodos, setTituloTodos] = useState("");
  const faltanTitulos = titulos.filter((t) => !t.trim()).length;
  const [aprobar, setAprobar] = useState(true);
  const [estados, setEstados] = useState<Estado[] | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/crm/espacios", { cache: "no-store" }).then(async (r) => {
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setError(d.error || "No se pudo cargar tu granja."); setEspacios([]); return; }
      const lista = (d.espacios ?? []) as Espacio[];
      setWhatsapp(d.whatsapp ?? "");
      setEspacios(lista);
      const guardado = localStorage.getItem(LS_ESPACIO);
      setEspacio((lista.find((e) => e.owner === elegida.espacio) ?? lista.find((e) => e.owner === guardado) ?? lista.find((e) => e.rol === "editor") ?? lista[0])?.owner ?? "");
    });
  }, []);

  useEffect(() => {
    if (!espacio) return;
    crmFetch(espacio, "personas")
      .then((d) => {
        setPersonas(d.personas ?? []); setCuentas(d.cuentas ?? []);
        const a = elegida.activa;
        setElegidas(a && (d.cuentas ?? []).some((c: Cuenta) => c.id === a && c.persona_id) ? [a] : []);
      })
      .catch((e) => setError((e as Error).message));
  }, [espacio]);

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && !enviando && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose, enviando]);

  const conPersona = cuentas.filter((c) => c.persona_id);
  const elegidasObj = useMemo(() => conPersona.filter((c) => elegidas.includes(c.id)), [conPersona, elegidas]);
  const plan = useMemo(() => repartir(videos.length, elegidasObj, modo), [videos.length, elegidasObj, modo]);
  const cuentaPorId = new Map(cuentas.map((c) => [c.id, c]));
  const personaNombre = (id: string) => personas.find((p) => p.id === id)?.name ?? "";

  const toggle = (id: string) => setElegidas((e) => (e.includes(id) ? e.filter((x) => x !== id) : [...e, id]));
  const togglePersona = (pid: string) => {
    const ids = conPersona.filter((c) => c.persona_id === pid).map((c) => c.id);
    const todas = ids.every((id) => elegidas.includes(id));
    setElegidas((e) => (todas ? e.filter((x) => !ids.includes(x)) : [...new Set([...e, ...ids])]));
  };

  const enviar = async () => {
    if (!plan.length || enviando || faltanTitulos) return;
    setEnviando(true); setError(null);
    setEstados(plan.map((_, i) => ({ i, pct: 0 })));
    const marcar = (i: number, p: Partial<Estado>) => setEstados((s) => (s ?? []).map((x) => (x.i === i ? { ...x, ...p } : x)));
    const cache = new Map<number, Blob>();
    for (let i = 0; i < plan.length; i++) {
      const e = plan[i];
      try {
        let blob = cache.get(e.video);
        if (!blob) { blob = await videos[e.video].obtener(); cache.set(e.video, blob); }
        await enviarVideo({
          espacio, archivo: blob, nombre: videos[e.video].nombre, titulo: titulos[e.video], personaId: e.persona, cuentas: e.cuentas,
          caption, aprobar, onPct: (pct) => marcar(i, { pct }),
        });
        marcar(i, { pct: 100, ok: true });
      } catch (err) {
        marcar(i, { error: (err as Error).message });
      }
    }
    setEnviando(false);
  };

  const terminado = !!estados && !enviando;
  const okCount = estados?.filter((s) => s.ok).length ?? 0;

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/80 backdrop-blur-sm" onClick={() => !enviando && onClose()}>
      <div className="mx-auto my-8 w-[min(760px,94vw)] rounded-2xl border border-line bg-panel p-5" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-lg font-bold"><Send size={18} className="text-brand-2" /> Enviar a la granja</h2>
          <button onClick={onClose} disabled={enviando} aria-label="Cerrar" className="rounded-lg p-2 text-mute hover:bg-panel-2 hover:text-ink"><X size={18} /></button>
        </div>
        <p className="mt-1 text-sm text-mute">
          {videos.length === 1 ? "1 video" : `${videos.length} videos`} · elige las cuentas para las que lo{videos.length === 1 ? "" : "s"} hiciste. La PC de la granja lo{videos.length === 1 ? "" : "s"} descarga sola (TrustFarm Desktop).
        </p>

        {espacios === null ? (
          <p className="mt-6 text-sm text-mute"><Loader2 size={14} className="mr-2 inline animate-spin" />Cargando tu granja…</p>
        ) : !espacios.length ? (
          <div className="mt-2"><TarjetaPro whatsapp={whatsapp} editor={false} /></div>
        ) : (
          <div className="mt-5 space-y-5">
            {espacios.length > 1 && (
              <label className="block text-xs text-mute">
                Granja
                <select value={espacio} onChange={(e) => { localStorage.setItem(LS_ESPACIO, e.target.value); setEspacio(e.target.value); }} disabled={enviando} className="input mt-1 text-sm">
                  {espacios.map((e) => <option key={e.owner} value={e.owner}>{e.rol === "owner" ? "Mi granja" : `${e.nombre} (editor)`}</option>)}
                </select>
              </label>
            )}

            <div>
              <p className="text-sm font-semibold">Cuentas</p>
              {!personas.length ? (
                <p className="mt-1 text-sm text-mute">
                  Aún no hay personas con cuentas. <Link href="/editar/revisar?s=personas" className="text-brand-2 hover:underline">Crear personas y cuentas</Link>
                </p>
              ) : (
                <div className="mt-2 max-h-72 space-y-3 overflow-y-auto rounded-xl border border-line p-3">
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
                            <button key={c.id} onClick={() => toggle(c.id)} disabled={enviando} className={`chip ${elegidas.includes(c.id) ? "chip-on" : ""}`}>
                              @{c.handle} · {RED_CRM[c.network]}
                            </button>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {videos.length > 1 && (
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
                Título{videos.length > 1 ? " de cada video" : " del video"} <span className="text-xs font-normal text-mute">(obligatorio)</span>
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
                      className={`input text-sm ${!titulos[i]?.trim() ? "!border-amber-500/60" : ""}`} />
                  </label>
                ))}
              </div>
            </div>

            <label className="block text-xs text-mute">
              Caption (lo publica la granja tal cual)
              <textarea value={caption} onChange={(e) => setCaption(e.target.value)} disabled={enviando} rows={3} maxLength={2200} placeholder="Texto + #hashtags" className="input mt-1 text-sm" />
            </label>

            <label className="flex cursor-pointer items-center gap-2 text-sm">
              <input type="checkbox" checked={aprobar} onChange={(e) => setAprobar(e.target.checked)} disabled={enviando} />
              Aprobar y enviar ya <span className="text-mute">(si lo quitas, queda en revisión para verlo antes)</span>
            </label>

            {plan.length > 0 && (
              <div className="rounded-xl border border-line bg-panel-2 p-3 text-xs">
                <p className="mb-1.5 font-semibold">{plan.length} envío{plan.length === 1 ? "" : "s"}:</p>
                <ul className="max-h-48 space-y-1 overflow-y-auto">
                  {plan.map((e, i) => {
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
                <p className="text-sm text-emerald-400">✓ {okCount} de {plan.length} enviado{plan.length === 1 ? "" : "s"}{aprobar ? " a la granja" : " a revisión"}.</p>
                <Link href="/editar/revisar" className="btn-ghost text-sm">Ver en Revisar y enviar</Link>
                <button onClick={onClose} className="btn-primary text-sm">Listo</button>
              </div>
            ) : (
              <button onClick={enviar} disabled={!plan.length || enviando || !!faltanTitulos} className="btn-primary">
                {enviando ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
                {!plan.length ? "Elige al menos una cuenta" : faltanTitulos ? `Falta${faltanTitulos === 1 ? "" : "n"} ${faltanTitulos} título${faltanTitulos === 1 ? "" : "s"}` : `Enviar ${plan.length} video${plan.length === 1 ? "" : "s"}`}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
