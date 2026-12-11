"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Clapperboard, Loader2, UserRoundCog, Users } from "lucide-react";
import { useCuenta } from "@/app/editar/CuentaContexto";
import TarjetaPro from "@/app/editar/revisar/TarjetaPro";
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
  const router = useRouter();
  const q = useSearchParams();
  const tabUrl = q.get("s");
  const tab: Tab = tabUrl === "personas" || tabUrl === "equipo" ? tabUrl : "videos";
  const setTab = (t: Tab) => router.push(t === "videos" ? "/editar/revisar" : `/editar/revisar?s=${t}`);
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

  // Avisa también al selector «Cuenta» de las herramientas (contexto del layout de /editar).
  const { recargar: recargarSelector } = useCuenta();
  const recargarTodo = useCallback(async () => { await Promise.all([recargar(), recargarSelector()]); }, [recargar, recargarSelector]);

  const actual = espacios?.find((e) => e.owner === espacio);
  const rol = actual?.rol ?? "owner";
  const cambiarEspacio = (owner: string) => {
    localStorage.setItem(LS_ESPACIO, owner);
    setSinPro(null);
    setEspacio(owner);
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
    <div>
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
        <div className="min-w-0">
          <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="eyebrow">Granja · Pro</p>
              <h1 className="mt-1 text-2xl font-bold">{titulo}</h1>
            </div>
            {espacios.length > 1 && (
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
          {avisos}
          {tab === "videos" && <Videos key={espacio} espacio={espacio} personas={personas} cuentas={cuentas} irAPersonas={() => setTab("personas")} />}
          {tab === "personas" && <Personas espacio={espacio} personas={personas} cuentas={cuentas} recargar={recargarTodo} />}
          {tab === "equipo" && (rol === "owner" ? <Equipo /> : <p className="card p-5 text-sm text-mute">Solo el dueño de la granja maneja el equipo.</p>)}
        </div>
      )}
    </div>
  );
}
