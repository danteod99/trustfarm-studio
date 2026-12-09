"use client";

import { useEffect, useState } from "react";
import { Loader2, Palette, Plus, Trash2, UserPlus, X } from "lucide-react";
import { ErrorBox } from "@/app/editar/ToolHeader";
import { NETWORKS, type Network } from "@/app/lib/granja";
import { RED_CRM } from "@/app/lib/crm-core";
import { crmFetch, type Cuenta, type Persona } from "@/app/editar/revisar/tipos";
import EditorPlantilla from "@/app/editar/por-cuenta/EditorPlantilla";
import { Puntos } from "@/app/editar/por-cuenta/Muestra";
import { plantillaPorDefecto, type Plantilla } from "@/app/lib/plantillas";

interface Props { espacio: string; personas: Persona[]; cuentas: Cuenta[]; recargar: () => Promise<void> }

// Personas de la granja y qué cuenta tiene cada una en TikTok, Instagram, Facebook y YouTube Shorts.
export default function Personas({ espacio, personas, cuentas, recargar }: Props) {
  const [nombre, setNombre] = useState("");
  const [creando, setCreando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sinPersona = cuentas.filter((c) => !c.persona_id);
  const [plantillas, setPlantillas] = useState<Record<string, Plantilla>>({});
  const [editando, setEditando] = useState<Cuenta | null>(null);
  useEffect(() => {
    crmFetch(espacio, "plantillas").then((d) => setPlantillas(d.plantillas ?? {})).catch(() => {});
  }, [espacio, cuentas.length]);
  const plantillaDe = (id: string) => plantillas[id] ?? plantillaPorDefecto(id);

  const crear = async () => {
    if (!nombre.trim() || creando) return;
    setCreando(true); setError(null);
    try {
      await crmFetch(espacio, "personas", { method: "POST", json: { name: nombre } });
      setNombre("");
      await recargar();
    } catch (e) { setError((e as Error).message); } finally { setCreando(false); }
  };

  return (
    <div className="space-y-5">
      <div className="card flex flex-wrap items-end gap-3 p-5">
        <label className="min-w-[220px] flex-1 text-sm">
          <span className="font-semibold">Nueva persona</span>
          <span className="block text-xs text-mute">Ej.: «María fitness», «Carlos autos». Cada persona agrupa sus cuentas de cada red.</span>
          <input value={nombre} onChange={(e) => setNombre(e.target.value)} onKeyDown={(e) => e.key === "Enter" && crear()} maxLength={60} placeholder="Nombre de la persona" className="input mt-2" />
        </label>
        <button onClick={crear} disabled={!nombre.trim() || creando} className="btn-primary">
          {creando ? <Loader2 size={15} className="animate-spin" /> : <UserPlus size={15} />} Crear persona
        </button>
      </div>

      {error && <ErrorBox msg={error} onClose={() => setError(null)} />}

      {!personas.length && <p className="text-sm text-mute">Aún no hay personas. Crea la primera arriba y agrégale sus cuentas.</p>}

      <div className="grid gap-4 md:grid-cols-2">
        {personas.map((p) => (
          <TarjetaPersona key={p.id} espacio={espacio} persona={p} cuentas={cuentas.filter((c) => c.persona_id === p.id)} sinPersona={sinPersona} recargar={recargar} onError={setError}
            plantillaDe={plantillaDe} onPlantilla={setEditando} />
        ))}
      </div>

      {editando && (
        <EditorPlantilla espacio={espacio} cuenta={editando} plantilla={plantillaDe(editando.id)}
          onGuardada={(pl) => setPlantillas((x) => ({ ...x, [editando.id]: pl }))} onClose={() => setEditando(null)} />
      )}
    </div>
  );
}

function TarjetaPersona({ espacio, persona, cuentas, sinPersona, recargar, onError, plantillaDe, onPlantilla }: {
  espacio: string; persona: Persona; cuentas: Cuenta[]; sinPersona: Cuenta[]; recargar: () => Promise<void>; onError: (m: string) => void;
  plantillaDe: (id: string) => Plantilla; onPlantilla: (c: Cuenta) => void;
}) {
  const [agregando, setAgregando] = useState<Network | null>(null);
  const [texto, setTexto] = useState("");
  const [busy, setBusy] = useState(false);

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try { await fn(); await recargar(); } catch (e) { onError((e as Error).message); } finally { setBusy(false); }
  };

  const agregar = (red: Network) => run(async () => {
    const d = await crmFetch(espacio, "cuentas", { method: "POST", json: { persona_id: persona.id, text: texto, network: red } });
    if (d.invalid?.length) onError(`No se entendió: ${d.invalid.slice(0, 3).join(" · ")}`);
    setTexto(""); setAgregando(null);
  });
  const asignar = (cuentaId: string) => run(() => crmFetch(espacio, `cuentas/${cuentaId}`, { method: "PATCH", json: { persona_id: persona.id } }));
  const soltar = (c: Cuenta) => run(() => crmFetch(espacio, `cuentas/${c.id}`, { method: "PATCH", json: { persona_id: null } }));
  const renombrar = (name: string) => name.trim() && name.trim() !== persona.name && run(() => crmFetch(espacio, `personas/${persona.id}`, { method: "PATCH", json: { name } }));
  const borrar = () => confirm(`¿Borrar a «${persona.name}»? Sus cuentas quedan guardadas, sin persona.`) && run(() => crmFetch(espacio, `personas/${persona.id}`, { method: "DELETE" }));

  return (
    <div className="card space-y-3 p-5">
      <div className="flex items-center gap-2">
        <input defaultValue={persona.name} onBlur={(e) => renombrar(e.target.value)} maxLength={60} className="input flex-1 !py-1.5 font-semibold" aria-label="Nombre de la persona" />
        {busy && <Loader2 size={15} className="animate-spin text-mute" />}
        <button onClick={borrar} disabled={busy} aria-label={`Borrar ${persona.name}`} className="p-1 text-mute hover:text-red-400"><Trash2 size={15} /></button>
      </div>

      <div className="divide-y divide-line rounded-xl border border-line">
        {NETWORKS.map((red) => {
          const deRed = cuentas.filter((c) => c.network === red);
          const libres = sinPersona.filter((c) => c.network === red);
          return (
            <div key={red} className="p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-mute">{RED_CRM[red]}</span>
                <button onClick={() => { setAgregando(agregando === red ? null : red); setTexto(""); }} className="flex items-center gap-1 text-xs text-brand-2 hover:underline">
                  <Plus size={13} /> Agregar
                </button>
              </div>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {deRed.length ? deRed.map((c) => (
                  <span key={c.id} className="flex items-center gap-1.5 rounded-md border border-line px-2 py-0.5 text-sm">
                    <Puntos p={plantillaDe(c.id)} />
                    @{c.handle}
                    <button onClick={() => onPlantilla(c)} aria-label={`Plantilla de @${c.handle}`} title="Plantilla (colores, gancho, subtítulos)" className="text-mute hover:text-brand-2"><Palette size={12} /></button>
                    <button onClick={() => soltar(c)} disabled={busy} aria-label={`Quitar @${c.handle}`} className="text-mute hover:text-red-400"><X size={12} /></button>
                  </span>
                )) : <span className="text-xs text-mute">Sin cuenta</span>}
              </div>
              {agregando === red && (
                <div className="mt-2 space-y-2">
                  <textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={2} placeholder={`@usuario o link del perfil de ${RED_CRM[red]} (una por línea)`} className="input font-mono text-xs" />
                  <div className="flex flex-wrap items-center gap-2">
                    <button onClick={() => agregar(red)} disabled={busy || !texto.trim()} className="btn-primary !py-1.5 text-xs">Guardar</button>
                    {libres.length > 0 && (
                      <select value="" onChange={(e) => e.target.value && asignar(e.target.value)} className="input !w-auto !py-1.5 text-xs">
                        <option value="">…o elegir una cuenta ya guardada</option>
                        {libres.map((c) => <option key={c.id} value={c.id}>@{c.handle}</option>)}
                      </select>
                    )}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
