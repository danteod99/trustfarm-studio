"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, FolderOpen, HardDrive, Loader2, Plus, RefreshCw, Save, Trash2, XCircle } from "lucide-react";
import ToolHeader, { ErrorBox } from "@/app/editar/ToolHeader";
import { useCuenta } from "@/app/editar/CuentaContexto";
import { RED_CRM } from "@/app/lib/crm-core";
import {
  cargarPcsDisponibles,
  guardarDestinoLocal,
  guardarPcsLocal,
  leerDestinosLocal,
  listarCarpetasPc,
  normalizarSubcarpeta,
  parseCodigoConexion,
  probarPc,
  type DestinoPc,
  type PcDirecta,
  type PingPcResult,
} from "@/app/lib/pc-directa";

export default function PcsConectadas() {
  const { cuentas, personas, plantillaDe, guardarPlantilla, pro } = useCuenta();
  const [pcs, setPcs] = useState<PcDirecta[]>([]);
  const [cargando, setCargando] = useState(true);
  const [faltaSql, setFaltaSql] = useState(false);
  const [estados, setEstados] = useState<Record<string, PingPcResult | "probando">>({});
  const [carpetasPorPc, setCarpetasPorPc] = useState<Record<string, string[]>>({});
  const [codigo, setCodigo] = useState("");
  const [nombreCustom, setNombreCustom] = useState("");
  const [conectando, setConectando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [destinosLocal, setDestinosLocal] = useState<Record<string, DestinoPc>>({});
  const [guardandoCuenta, setGuardandoCuenta] = useState<string | null>(null);

  const verificarUna = useCallback(async (pc: PcDirecta) => {
    setEstados((prev) => ({ ...prev, [pc.id]: "probando" }));
    const res = await probarPc(pc);
    setEstados((prev) => ({ ...prev, [pc.id]: res }));
    if (res.ok) {
      const carpetas = await listarCarpetasPc(pc);
      setCarpetasPorPc((prev) => ({ ...prev, [pc.id]: carpetas }));
    }
  }, []);

  const recargar = useCallback(async () => {
    setCargando(true);
    const { pcs: lista, faltaSql: sinSql } = await cargarPcsDisponibles();
    setPcs(lista);
    setFaltaSql(sinSql);
    setDestinosLocal(leerDestinosLocal());
    setCargando(false);
    lista.forEach((pc) => { void verificarUna(pc); });
  }, [verificarUna]);

  useEffect(() => {
    void recargar();
  }, [recargar]);

  const agregarPc = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setAviso(null);
    const parsed = parseCodigoConexion(codigo);
    if (!parsed) {
      setError("El código de conexión no es válido. Cópialo desde TrustFarm Desktop → Ajustes → Acceso remoto → Conexión directa con Studio.");
      return;
    }
    setConectando(true);
    try {
      const ping = await probarPc({ url: parsed.url, token: parsed.token });
      if (!ping.ok) {
        setError(ping.error || "No se pudo verificar la PC.");
        setConectando(false);
        return;
      }
      const nombre = nombreCustom.trim() || ping.nombre || parsed.nombre;
      const resp = await fetch("/api/crm/pcs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nombre, url: parsed.url, token: parsed.token, carpeta_base: ping.carpeta }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data.pc) {
        throw new Error(data.error || "No se pudo guardar la PC.");
      }
      const nueva = data.pc as PcDirecta;
      const siguientes = [nueva, ...pcs.filter((p) => p.id !== nueva.id && p.url !== nueva.url)];
      setPcs(siguientes);
      guardarPcsLocal(siguientes);
      if (data.faltaSql) setFaltaSql(true);
      setEstados((prev) => ({ ...prev, [nueva.id]: ping }));
      const carpetas = await listarCarpetasPc(nueva);
      setCarpetasPorPc((prev) => ({ ...prev, [nueva.id]: carpetas }));
      setCodigo("");
      setNombreCustom("");
      setAviso(`PC «${nueva.nombre}» conectada y lista para recibir videos.`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setConectando(false);
    }
  };

  const quitarPc = async (pc: PcDirecta) => {
    setError(null);
    const siguientes = pcs.filter((p) => p.id !== pc.id);
    setPcs(siguientes);
    guardarPcsLocal(siguientes);
    await fetch(`/api/crm/pcs/${encodeURIComponent(pc.id)}`, { method: "DELETE" }).catch(() => {});
  };

  const destinoDe = (cuentaId: string, handle: string): DestinoPc | undefined => {
    const p = plantillaDe(cuentaId).destinoPc ?? destinosLocal[cuentaId];
    if (!p) return undefined;
    return { pcId: p.pcId, subcarpeta: p.subcarpeta || `@${handle}` };
  };

  const guardarDestinoCuenta = async (cuentaId: string, pcId: string, subcarpeta: string) => {
    setGuardandoCuenta(cuentaId);
    setError(null);
    const destino: DestinoPc | undefined = pcId ? { pcId, subcarpeta: normalizarSubcarpeta(subcarpeta) } : undefined;
    guardarDestinoLocal(cuentaId, destino);
    setDestinosLocal(leerDestinosLocal());
    if (pro) {
      try {
        const base = plantillaDe(cuentaId);
        const next = { ...base };
        if (destino) next.destinoPc = destino;
        else delete next.destinoPc;
        await guardarPlantilla(cuentaId, next);
      } catch (err) {
        setError((err as Error).message);
      }
    }
    setGuardandoCuenta(null);
  };

  const personaNombre = (id: string | null) => personas.find((p) => p.id === id)?.name ?? "";

  return (
    <div className="mx-auto max-w-4xl px-4 py-8">
      <ToolHeader
        icon={<HardDrive size={20} />}
        title="PCs conectadas"
        subtitle="Envía tus videos aprobados directo a las carpetas de tus PCs de granja (TrustFarm Desktop) por tu red privada, sin pasar por la nube."
      />

      <div className="card mb-6 space-y-4 p-5">
        <div>
          <p className="font-semibold">Conectar una PC de la granja</p>
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-xs text-mute">
            <li>Abre <b className="text-ink">TrustFarm Desktop</b> en la PC de tu granja → <b className="text-ink">Ajustes → Acceso remoto → Conexión directa con Studio</b>.</li>
            <li>Elige la carpeta raíz donde quieres recibir los videos y pulsa <b className="text-ink">Activar</b>.</li>
            <li>Pulsa <b className="text-ink">Copiar código</b> y pégalo aquí abajo.</li>
          </ol>
        </div>

        <form onSubmit={agregarPc} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-[1fr_220px]">
            <input
              value={codigo}
              onChange={(e) => setCodigo(e.target.value)}
              placeholder="Pega aquí el código de conexión (tfpc1:…)"
              disabled={conectando}
              className="input font-mono text-xs"
            />
            <input
              value={nombreCustom}
              onChange={(e) => setNombreCustom(e.target.value)}
              placeholder="Nombre (opcional, ej. PC Granja 1)"
              disabled={conectando}
              maxLength={80}
              className="input text-xs"
            />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button type="submit" disabled={conectando || !codigo.trim()} className="btn-primary text-sm">
              {conectando ? <Loader2 size={15} className="animate-spin" /> : <Plus size={15} />}
              Probar y conectar PC
            </button>
            {aviso && <span className="text-xs text-emerald-400">✓ {aviso}</span>}
          </div>
        </form>

        {error && <ErrorBox msg={error} onClose={() => setError(null)} />}
        {faltaSql && (
          <p className="text-xs text-amber-300">
            Guardado en este navegador. Para sincronizar tus PCs en todos tus dispositivos, ejecuta <code className="font-mono">supabase/22_pcs_directas.sql</code>.
          </p>
        )}
      </div>

      <div className="card mb-6 space-y-3 p-5">
        <div className="flex items-center justify-between gap-2">
          <p className="font-semibold">Tus PCs ({pcs.length})</p>
          <button type="button" onClick={recargar} disabled={cargando} className="btn-ghost !py-1.5 text-xs">
            <RefreshCw size={13} className={cargando ? "animate-spin" : ""} /> Actualizar estado
          </button>
        </div>

        {cargando ? (
          <p className="text-sm text-mute"><Loader2 size={14} className="mr-2 inline animate-spin" />Cargando PCs…</p>
        ) : !pcs.length ? (
          <p className="text-sm text-mute">Todavía no has conectado ninguna PC. Pega un código arriba para empezar.</p>
        ) : (
          <div className="space-y-2.5">
            {pcs.map((pc) => {
              const st = estados[pc.id];
              const carpetas = carpetasPorPc[pc.id] ?? [];
              return (
                <div key={pc.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-panel-2 p-3.5">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-sm">{pc.nombre}</span>
                      {st === "probando" ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-white/5 px-2 py-0.5 text-[11px] text-mute">
                          <Loader2 size={11} className="animate-spin" /> Probando…
                        </span>
                      ) : st?.ok ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] text-emerald-400">
                          <CheckCircle2 size={11} /> En línea
                        </span>
                      ) : st ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-red-500/15 px-2 py-0.5 text-[11px] text-red-300" title={st.error}>
                          <XCircle size={11} /> Sin conexión
                        </span>
                      ) : null}
                    </div>
                    <p className="truncate text-xs text-mute">
                      <FolderOpen size={12} className="mr-1 inline" />
                      {(st && st !== "probando" && st.carpeta) || pc.carpeta_base || "Carpeta raíz de la PC"}
                    </p>
                    {carpetas.length > 0 && (
                      <p className="truncate text-[11px] text-mute">
                        Subcarpetas detectadas: {carpetas.slice(0, 8).join(", ")}{carpetas.length > 8 ? ` (+${carpetas.length - 8})` : ""}
                      </p>
                    )}
                    {st && st !== "probando" && !st.ok && st.error && (
                      <p className="text-[11px] text-red-300">{st.error}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <button type="button" onClick={() => verificarUna(pc)} className="btn-ghost !px-2.5 !py-1.5 text-xs">
                      <RefreshCw size={12} /> Probar
                    </button>
                    <button type="button" onClick={() => quitarPc(pc)} className="btn-ghost !px-2.5 !py-1.5 text-xs text-red-300 hover:!text-red-200">
                      <Trash2 size={12} /> Quitar
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {pcs.length > 0 && cuentas.length > 0 && (
        <div className="card space-y-3 p-5">
          <div>
            <p className="font-semibold">Carpeta destino por cuenta</p>
            <p className="text-xs text-mute">
              Al aprobar videos para estas cuentas en Cortos, Variaciones, Multiclipping o Crear por cuenta, se guardarán directo en la PC y subcarpeta que elijas.
            </p>
          </div>
          <div className="space-y-2">
            {cuentas.map((c) => {
              const actual = destinoDe(c.id, c.handle);
              const pcId = actual?.pcId ?? "";
              const sub = actual?.subcarpeta ?? `@${c.handle}`;
              const sugerencias = pcId ? carpetasPorPc[pcId] ?? [] : [];
              return (
                <CuentaDestinoRow
                  key={c.id}
                  handle={c.handle}
                  meta={`${personaNombre(c.persona_id)} · ${RED_CRM[c.network]}`}
                  pcs={pcs}
                  pcIdInicial={pcId}
                  subInicial={sub}
                  sugerencias={sugerencias}
                  guardando={guardandoCuenta === c.id}
                  onGuardar={(nuevoPc, nuevaSub) => guardarDestinoCuenta(c.id, nuevoPc, nuevaSub)}
                />
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

function CuentaDestinoRow({
  handle,
  meta,
  pcs,
  pcIdInicial,
  subInicial,
  sugerencias,
  guardando,
  onGuardar,
}: {
  handle: string;
  meta: string;
  pcs: PcDirecta[];
  pcIdInicial: string;
  subInicial: string;
  sugerencias: string[];
  guardando: boolean;
  onGuardar: (pcId: string, subcarpeta: string) => void;
}) {
  const [pcId, setPcId] = useState(pcIdInicial);
  const [sub, setSub] = useState(subInicial);
  const cambio = pcId !== pcIdInicial || sub !== subInicial;

  useEffect(() => {
    setPcId(pcIdInicial);
    setSub(subInicial);
  }, [pcIdInicial, subInicial]);

  return (
    <div className="grid items-center gap-2 rounded-xl border border-line bg-panel-2 p-3 sm:grid-cols-[170px_1fr_1fr_auto]">
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold">@{handle}</p>
        <p className="truncate text-[11px] text-mute">{meta}</p>
      </div>
      <select
        value={pcId}
        onChange={(e) => {
          const next = e.target.value;
          setPcId(next);
          if (next && !sub) setSub(`@${handle}`);
        }}
        className="input text-xs"
      >
        <option value="">Envío normal (nube)</option>
        {pcs.map((p) => (
          <option key={p.id} value={p.id}>{p.nombre}</option>
        ))}
      </select>
      <div>
        <input
          list={`folders-${handle}`}
          value={sub}
          onChange={(e) => setSub(e.target.value)}
          disabled={!pcId}
          placeholder={`@${handle}`}
          className="input text-xs disabled:opacity-45"
        />
        {sugerencias.length > 0 && (
          <datalist id={`folders-${handle}`}>
            {sugerencias.map((f) => <option key={f} value={f} />)}
          </datalist>
        )}
      </div>
      <button
        type="button"
        disabled={!cambio || guardando}
        onClick={() => onGuardar(pcId, sub)}
        className="btn-primary !px-3 !py-2 text-xs disabled:opacity-40"
      >
        {guardando ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}
        Guardar
      </button>
    </div>
  );
}
