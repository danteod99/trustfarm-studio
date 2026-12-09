"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Clapperboard, Crown, Loader2, MessageCircle, UserRoundCog, Users } from "lucide-react";
import Videos from "@/app/editar/revisar/Videos";
import Personas from "@/app/editar/revisar/Personas";
import Equipo from "@/app/editar/revisar/Equipo";
import { crmFetch, type Cuenta, type Espacio, type Persona } from "@/app/editar/revisar/tipos";

type Tab = "videos" | "personas" | "equipo";
const LS_ESPACIO = "crm.espacio"; // clave vieja: conserva la granja elegida

// Revisar y enviar (Editar): el editor sube videos por persona, los revisa como se verían en TikTok / Instagram / Facebook /
// YouTube Shorts y al aprobarlos se envían a la granja (TrustFarm Desktop del dueño los recoge).
export default function Revisar() {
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
        if (!r.ok) { if (d.missingTable) setFaltaSql(true); throw new Error(d.error || "No se pudo cargar."); }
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

  const avisos = (
    <>
      {faltaSql && (
        <div className="card mb-5 border-amber-400/50 bg-amber-400/5 p-4 text-sm text-amber-200">
          <b>Revisar y enviar aún no está activado</b> en esta instalación: falta correr <code>supabase/19_crm_editor.sql</code> en la base de datos.
        </div>
      )}
      {error && !faltaSql && <div className="card mb-5 border-red-500/50 bg-red-500/5 p-4 text-sm text-red-300">{error}</div>}
    </>
  );

  const titulo = tabs.find(([k]) => k === tab)?.[1] ?? "";

  return (
    <div className="mx-auto max-w-7xl px-4 py-8">
      {espacios === null ? (
        <p className="mt-8 text-sm text-mute"><Loader2 size={14} className="mr-2 inline animate-spin" />Cargando…</p>
      ) : !espacio || faltaSql || sinPro ? (
        <div className="mx-auto max-w-3xl">
          <Link href="/editar" className="eyebrow hover:underline">← Editar</Link>
          <h1 className="mt-2 text-3xl font-bold sm:text-4xl">Revisar y enviar a la granja</h1>
          <div className="mt-6">{avisos}</div>
          {sinPro && <TarjetaPro whatsapp={sinPro.whatsapp} editor={sinPro.editor} />}
        </div>
      ) : (
        <div className="lg:grid lg:grid-cols-[230px_1fr] lg:gap-8">
          {/* Menú de la herramienta: columna a la izquierda en pantallas grandes; fila deslizable arriba en celular. */}
          <aside className="mb-6 lg:mb-0">
            <div className="lg:sticky lg:top-24 lg:space-y-5">
              <div className="hidden lg:block">
                <Link href="/editar" className="eyebrow hover:underline">← Editar</Link>
                <p className="mt-1 text-lg font-bold">Revisar y enviar</p>
              </div>

              {espacios.length > 1 ? (
                <label className="mb-3 block text-xs text-mute lg:mb-0">
                  Granja
                  <select value={espacio} onChange={(e) => cambiarEspacio(e.target.value)} className="input mt-1 !py-2 text-sm">
                    {espacios.map((e) => (
                      <option key={e.owner} value={e.owner}>{e.rol === "owner" ? "Mi granja" : `${e.nombre} (editor)`}</option>
                    ))}
                  </select>
                </label>
              ) : (
                <p className="mb-3 hidden text-xs text-mute lg:mb-0 lg:block">
                  Granja: <span className="text-ink">{actual?.rol === "editor" ? actual.nombre : "Mi granja"}</span>
                  {actual?.rol === "editor" && <span className="ml-1 rounded bg-panel-2 px-1.5 py-0.5">editor</span>}
                </p>
              )}

              <nav className="flex gap-1.5 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible lg:pb-0">
                {tabs.map(([k, label, icon]) => (
                  <button
                    key={k}
                    onClick={() => setTab(k)}
                    className={`flex shrink-0 items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-sm font-semibold transition ${
                      tab === k ? "bg-brand-2/15 text-ink ring-1 ring-brand-2/40" : "text-mute hover:bg-panel-2 hover:text-ink"
                    }`}
                  >
                    <span className={tab === k ? "text-brand-2" : ""}>{icon}</span> {label}
                  </button>
                ))}
              </nav>

              <p className="hidden text-xs leading-relaxed text-mute lg:block">
                Lo aprobado se envía solo a la granja: TrustFarm Desktop lo deja en el bucle de cada persona.
              </p>
            </div>
          </aside>

          <main className="min-w-0">
            <h1 className="mb-5 text-2xl font-bold">{titulo}</h1>
            {avisos}
            {tab === "videos" && <Videos key={espacio} espacio={espacio} personas={personas} cuentas={cuentas} irAPersonas={() => setTab("personas")} />}
            {tab === "personas" && <Personas espacio={espacio} personas={personas} cuentas={cuentas} recargar={recargar} />}
            {tab === "equipo" && rol === "owner" && <Equipo />}
          </main>
        </div>
      )}
    </div>
  );
}

function TarjetaPro({ whatsapp, editor }: { whatsapp: string; editor: boolean }) {
  return (
    <div className="card space-y-4 border-sky-400/40 bg-sky-400/5 p-6">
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
