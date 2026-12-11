"use client";

import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { crmFetch, type Cuenta, type Espacio, type Persona } from "@/app/editar/revisar/tipos";
import { plantillaPorDefecto, type Herramienta, type Plantilla } from "@/app/lib/plantillas";

// Cuenta elegida en Editar (Pro): se elige una vez arriba y sigue elegida en todas las herramientas. Cada herramienta
// carga la preconfiguración de esa cuenta (su plantilla + sus opciones guardadas) y el envío a la granja ya la trae.

const LS_ESPACIO = "crm.espacio";
const LS_CUENTA = "editar.cuenta";

interface Ctx {
  /** null = cargando; false = sin Pro (no se muestra el selector). */
  pro: boolean | null;
  espacios: Espacio[];
  espacio: string;
  setEspacio: (owner: string) => void;
  personas: Persona[];
  /** Cuentas con persona (las únicas que reciben en la granja), en orden de persona. */
  cuentas: Cuenta[];
  activa: string;
  setActiva: (id: string) => void;
  cuenta: Cuenta | null;
  plantillaDe: (id: string) => Plantilla;
  /** Plantilla de la cuenta elegida (null si no hay). */
  plantilla: Plantilla | null;
  guardarPlantilla: (id: string, p: Plantilla) => Promise<Plantilla>;
  /** Opciones guardadas de una herramienta para la cuenta elegida. */
  preconfig: (h: Herramienta) => Record<string, unknown> | null;
  guardarPreconfig: (h: Herramienta, valores: Record<string, unknown>) => Promise<void>;
  faltaSql: boolean;
  /** Vuelve a pedir personas/cuentas/plantillas (p. ej. tras agregar una persona en «Personas y cuentas»). */
  recargar: () => Promise<void>;
}

const vacio: Ctx = {
  pro: null, espacios: [], espacio: "", setEspacio: () => {}, personas: [], cuentas: [], activa: "", setActiva: () => {},
  cuenta: null, plantillaDe: plantillaPorDefecto, plantilla: null, guardarPlantilla: async (_, p) => p,
  preconfig: () => null, guardarPreconfig: async () => {}, faltaSql: false, recargar: async () => {},
};

const CuentaCtx = createContext<Ctx>(vacio);

export function CuentaProvider({ children }: { children: React.ReactNode }) {
  const [pro, setPro] = useState<boolean | null>(null);
  const [espacios, setEspacios] = useState<Espacio[]>([]);
  const [espacio, setEspacioRaw] = useState("");
  const [personas, setPersonas] = useState<Persona[]>([]);
  const [todas, setTodas] = useState<Cuenta[]>([]);
  const [plantillas, setPlantillas] = useState<Record<string, Plantilla>>({});
  const [faltaSql, setFaltaSql] = useState(false);
  const [activa, setActivaRaw] = useState("");
  const plantillasRef = useRef(plantillas);
  plantillasRef.current = plantillas;

  useEffect(() => {
    fetch("/api/crm/espacios", { cache: "no-store" }).then(async (r) => {
      const d = await r.json().catch(() => ({}));
      const lista = r.ok ? ((d.espacios ?? []) as Espacio[]) : [];
      setEspacios(lista);
      setPro(lista.length > 0);
      const guardado = localStorage.getItem(LS_ESPACIO);
      setEspacioRaw((lista.find((e) => e.owner === guardado) ?? lista.find((e) => e.rol === "editor") ?? lista[0])?.owner ?? "");
    }).catch(() => setPro(false));
  }, []);

  const recargar = useCallback(async () => {
    if (!espacio) return;
    try {
      const [a, b] = await Promise.all([crmFetch(espacio, "personas"), crmFetch(espacio, "plantillas").catch(() => ({ plantillas: {} }))]);
      setPersonas(a.personas ?? []); setTodas(a.cuentas ?? []);
      setPlantillas(b.plantillas ?? {}); setFaltaSql(!!b.faltaSql);
      const guardada = localStorage.getItem(LS_CUENTA) ?? "";
      setActivaRaw(((a.cuentas ?? []) as Cuenta[]).some((c) => c.id === guardada && c.persona_id) ? guardada : "");
    } catch {
      setPersonas([]); setTodas([]);
    }
  }, [espacio]);

  // El layout de /editar no se desmonta al cambiar de herramienta: se recarga al entrar a cada pantalla y al volver
  // a la pestaña, para que una persona/cuenta agregada (aquí, en otra pestaña o por otro editor) aparezca en el selector.
  const path = usePathname();
  useEffect(() => { void recargar(); }, [recargar, path]);
  useEffect(() => {
    const alVolver = () => { if (document.visibilityState === "visible") void recargar(); };
    document.addEventListener("visibilitychange", alVolver);
    return () => document.removeEventListener("visibilitychange", alVolver);
  }, [recargar]);

  const setEspacio = useCallback((owner: string) => { localStorage.setItem(LS_ESPACIO, owner); setEspacioRaw(owner); }, []);
  const setActiva = useCallback((id: string) => { localStorage.setItem(LS_CUENTA, id); setActivaRaw(id); }, []);

  const cuentas = useMemo(() => {
    const orden = new Map(personas.map((p, i) => [p.id, i]));
    return todas.filter((c) => c.persona_id && orden.has(c.persona_id)).sort((a, b) => orden.get(a.persona_id!)! - orden.get(b.persona_id!)!);
  }, [todas, personas]);

  const plantillaDe = useCallback((id: string) => plantillas[id] ?? plantillaPorDefecto(id), [plantillas]);
  const cuenta = cuentas.find((c) => c.id === activa) ?? null;
  const plantilla = cuenta ? plantillaDe(cuenta.id) : null;

  const guardarPlantilla = useCallback(async (id: string, p: Plantilla) => {
    const d = await crmFetch(espacio, "plantillas", { method: "PUT", json: { cuenta_id: id, plantilla: p } });
    setPlantillas((x) => ({ ...x, [id]: d.plantilla }));
    return d.plantilla as Plantilla;
  }, [espacio]);

  const preconfig = useCallback((h: Herramienta) => (cuenta ? plantillaDe(cuenta.id).herramientas[h] ?? null : null), [cuenta, plantillaDe]);

  const guardarPreconfig = useCallback(async (h: Herramienta, valores: Record<string, unknown>) => {
    if (!cuenta) return;
    // Se relee del servidor: la plantilla pudo cambiar en otra pantalla (Crear por cuenta, Personas).
    const d = await crmFetch(espacio, "plantillas").catch(() => null);
    const base = (d?.plantillas?.[cuenta.id] as Plantilla | undefined) ?? plantillasRef.current[cuenta.id] ?? plantillaPorDefecto(cuenta.id);
    await guardarPlantilla(cuenta.id, { ...base, herramientas: { ...base.herramientas, [h]: valores } });
  }, [cuenta, espacio, guardarPlantilla]);

  const value: Ctx = {
    pro, espacios, espacio, setEspacio, personas, cuentas, activa: cuenta ? activa : "", setActiva, cuenta, plantillaDe, plantilla,
    guardarPlantilla, preconfig, guardarPreconfig, faltaSql, recargar,
  };
  return <CuentaCtx.Provider value={value}>{children}</CuentaCtx.Provider>;
}

export const useCuenta = () => useContext(CuentaCtx);

/**
 * Carga la preconfiguración de la herramienta cada vez que se elige otra cuenta.
 * `aplicar(guardado, plantilla)`: guardado = opciones guardadas de esa herramienta (o null), plantilla = la de la cuenta.
 */
export function usePreconfig(h: Herramienta, aplicar: (guardado: Record<string, unknown> | null, plantilla: Plantilla) => void) {
  const { cuenta, plantilla, preconfig } = useCuenta();
  const ref = useRef(aplicar);
  ref.current = aplicar;
  const clave = cuenta ? `${cuenta.id}:${JSON.stringify(plantilla?.herramientas[h] ?? null)}:${plantilla?.subtitulos.activo}` : "";
  const ultima = useRef("");
  useEffect(() => {
    if (!cuenta || !plantilla || clave === ultima.current) return;
    // Solo al cambiar de cuenta (no al guardar la misma preconfiguración que ya está en pantalla).
    const misma = ultima.current.split(":")[0] === cuenta.id;
    ultima.current = clave;
    if (!misma) ref.current(preconfig(h), plantilla);
  }, [clave]); // eslint-disable-line react-hooks/exhaustive-deps
}
