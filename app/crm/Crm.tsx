"use client";

import { useCallback, useEffect, useState } from "react";
import { Clapperboard, Crown, Loader2, MessageCircle, UserRoundCog, Users } from "lucide-react";
import Videos from "@/app/crm/Videos";
import Personas from "@/app/crm/Personas";
import Equipo from "@/app/crm/Equipo";
import { crmFetch, type Cuenta, type Espacio, type Persona } from "@/app/crm/tipos";

type Tab = "videos" | "personas" | "equipo";
const LS_ESPACIO = "crm.espacio";

// CRM de videos: el editor sube videos por persona, los revisa como se verían en TikTok / Instagram / Facebook /
// YouTube Shorts y al aprobarlos se envían a la granja (TrustFarm Desktop del dueño los recoge).
export default function Crm() {
  const [espacios, setEspacios] = useState<Espacio[] | null>(null);
  const [espacio, setEspacio] = useState<string>("");
  const [tab, setTab] = useState<Tab>("videos");
  const [personas, setPersonas] = useState<Persona[]>([]);
  const [cuentas, setCuentas] = useState<Cuenta[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [faltaSql, setFaltaSql] = useState(false);
  const [sinPro, setSinPro] = useState<{ whatsapp: string; editor: boolean } | null>(null);

  useEffect(() => {
    fetch("/api/crm/espacios", { cache: "no-store" })
      .then(async (r) => {
        const d = await r.json().catch(() => ({}));
        if (!r.ok) { if (d.missingTable) setFaltaSql(true); throw new Error(d.error || "No se pudo cargar el CRM."); }
        const lista = (d.espacios ?? []) as Espacio[];
        setEspacios(lista);
        if (!lista.length) setSinPro({ whatsapp: d.whatsapp, editor: false });
        const guardado = localStorage.getItem(LS_ESPACIO);
        // Un editor normalmente trabaja en la granja que lo invitó: se abre esa si no eligió otra.
        const elegido = lista.find((e) => e.owner === guardado) ?? lista.find((e) => e.rol === "editor") ?? lista[0];
        setEspacio(elegido?.owner ?? "");
      })
      .catch((e) => { setError(e.message); setEspacios([]); });
  }, []);

  const rolDe = (owner: string) => espacios?.find((e) => e.owner === owner)?.rol;

  const recargar = useCallback(async () => {
    if (!espacio) return;
    try {
      const d = await crmFetch(espacio, "personas");
      setPersonas(d.personas ?? []);
      setCuentas(d.cuentas ?? []);
      setError(null);
    } catch (e) {
      const err = e as { missingTable?: boolean; sinPro?: boolean; whatsapp?: string };
      if (err.missingTable) setFaltaSql(true);
      if (err.sinPro) { setSinPro({ whatsapp: err.whatsapp ?? "", editor: rolDe(espacio) === "editor" }); return; }
      setError((e as Error).message);
    }
  }, [espacio]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { recargar(); }, [recargar]);

  const actual = espacios?.find((e) => e.owner === espacio);
  const rol = actual?.rol ?? "owner";
  const cambiarEspacio = (owner: string) => {
    localStorage.setItem(LS_ESPACIO, owner);
    setSinPro(null);
    setEspacio(owner);
    setTab("videos");
  };

  const tabs: [Tab, string, React.ReactNode][] = [
    ["videos", "Videos", <Clapperboard key="v" size={15} />],
    ["personas", `Personas y cuentas${personas.length ? ` (${personas.length})` : ""}`, <Users key="p" size={15} />],
    ...(rol === "owner" ? [["equipo", "Equipo", <UserRoundCog key="e" size={15} />] as [Tab, string, React.ReactNode]] : []),
  ];

  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow">Editor → granja</p>
          <h1 className="mt-2 text-3xl font-bold sm:text-4xl">CRM de videos</h1>
          <p className="mt-2 max-w-2xl text-mute">
            Sube los videos de cada persona, míralos como se verían en TikTok, Instagram, Facebook y YouTube Shorts, y apruébalos:
            lo aprobado se envía solo a la granja y TrustFarm Desktop lo deja en el bucle de esa persona.
          </p>
        </div>
        {espacios && espacios.length > 1 && (
          <label className="text-xs text-mute">
            Granja
            <select value={espacio} onChange={(e) => cambiarEspacio(e.target.value)} className="input mt-1 !py-2 text-sm">
              {espacios.map((e) => (
                <option key={e.owner} value={e.owner}>{e.rol === "owner" ? "Mi granja" : `${e.nombre} (editor)`}</option>
              ))}
            </select>
          </label>
        )}
      </div>

      {faltaSql && (
        <div className="card mt-5 border-amber-400/50 bg-amber-400/5 p-4 text-sm text-amber-200">
          <b>El CRM aún no está activado</b> en esta instalación: falta correr <code>supabase/19_crm_editor.sql</code> en la base de datos.
        </div>
      )}
      {error && !faltaSql && <div className="card mt-5 border-red-500/50 bg-red-500/5 p-4 text-sm text-red-300">{error}</div>}

      {sinPro && <TarjetaPro whatsapp={sinPro.whatsapp} editor={sinPro.editor} />}

      {espacios === null ? (
        <p className="mt-8 text-sm text-mute"><Loader2 size={14} className="mr-2 inline animate-spin" />Cargando…</p>
      ) : espacio && !faltaSql && !sinPro ? (
        <>
          <div className="mt-6 flex gap-2 overflow-x-auto border-b border-line">
            {tabs.map(([k, label, icon]) => (
              <button
                key={k}
                onClick={() => setTab(k)}
                className={`-mb-px flex shrink-0 items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-semibold transition ${
                  tab === k ? "border-brand-2 text-ink" : "border-transparent text-mute hover:text-ink"
                }`}
              >
                <span className={tab === k ? "text-brand-2" : ""}>{icon}</span> {label}
              </button>
            ))}
          </div>
          <div className="mt-6">
            {tab === "videos" && <Videos key={espacio} espacio={espacio} personas={personas} cuentas={cuentas} irAPersonas={() => setTab("personas")} />}
            {tab === "personas" && <Personas espacio={espacio} personas={personas} cuentas={cuentas} recargar={recargar} />}
            {tab === "equipo" && rol === "owner" && <Equipo />}
          </div>
        </>
      ) : null}
    </div>
  );
}

function TarjetaPro({ whatsapp, editor }: { whatsapp: string; editor: boolean }) {
  return (
    <div className="card mt-6 space-y-4 border-sky-400/40 bg-sky-400/5 p-6">
      <p className="flex items-center gap-2 text-sm font-semibold text-sky-300"><Crown size={16} /> TrustFarm Studio Pro</p>
      {editor ? (
        <p className="text-sm text-mute">La granja que te invitó ya no tiene Pro. Pídele al dueño que lo renueve para seguir subiendo y aprobando videos.</p>
      ) : (
        <>
          <h2 className="text-xl font-bold">Gestiona tu granja con tu equipo</h2>
          <ul className="space-y-1.5 text-sm text-mute">
            <li>• Personas con sus cuentas de TikTok, Instagram, Facebook y YouTube Shorts</li>
            <li>• Invita editores: suben, revisan y aprueban los videos</li>
            <li>• Vista previa de cómo se ve cada video en cada red</li>
            <li>• Lo aprobado llega solo a tu granja con TrustFarm Desktop</li>
            <li>• Incluye los créditos del Plan mensual cada mes</li>
          </ul>
          <p className="text-sm">Consulta el precio y actívalo por WhatsApp.</p>
          {whatsapp && (
            <a href={whatsapp} target="_blank" rel="noopener noreferrer" className="btn-primary w-fit">
              <MessageCircle size={15} /> Activar Pro por WhatsApp
            </a>
          )}
        </>
      )}
    </div>
  );
}
