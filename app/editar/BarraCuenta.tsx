"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { CheckCircle2, Loader2, Palette, Save } from "lucide-react";
import { useCuenta } from "@/app/editar/CuentaContexto";
import EditorPlantilla from "@/app/editar/por-cuenta/EditorPlantilla";
import { Puntos } from "@/app/editar/por-cuenta/Muestra";
import { RED_CRM } from "@/app/lib/crm-core";
import { getLook, type Herramienta } from "@/app/lib/plantillas";

/** Rutas con su propia elección de cuentas (o sin herramienta). */
const SIN_BARRA = ["/editar/revisar", "/editar/por-cuenta"];

// Selector de cuenta arriba de cada herramienta de Editar: al elegirla se cargan sus preconfiguraciones.
export default function BarraCuenta() {
  const path = usePathname();
  const { pro, espacios, espacio, setEspacio, personas, cuentas, activa, setActiva, cuenta, plantilla, guardarPlantilla } = useCuenta();
  const [editando, setEditando] = useState(false);
  if (!pro || SIN_BARRA.some((r) => path.startsWith(r))) return null;

  return (
    <div className="card mb-5 flex flex-wrap items-center gap-3 border-brand/30 p-3">
      <label className="flex min-w-[240px] flex-1 items-center gap-2 text-sm">
        <span className="shrink-0 font-semibold">Cuenta</span>
        <select value={activa} onChange={(e) => setActiva(e.target.value)} className="input !py-1.5 text-sm">
          <option value="">{cuentas.length ? "Sin cuenta (opciones normales)" : "Aún no hay cuentas agregadas"}</option>
          {personas.map((p) => {
            const deP = cuentas.filter((c) => c.persona_id === p.id);
            return deP.length ? (
              <optgroup key={p.id} label={p.name}>
                {deP.map((c) => <option key={c.id} value={c.id}>@{c.handle} · {RED_CRM[c.network]}</option>)}
              </optgroup>
            ) : null;
          })}
        </select>
      </label>
      {espacios.length > 1 && (
        <select value={espacio} onChange={(e) => setEspacio(e.target.value)} className="input !w-auto !py-1.5 text-sm" aria-label="Granja">
          {espacios.map((e) => <option key={e.owner} value={e.owner}>{e.rol === "owner" ? "Mi granja" : `${e.nombre} (editor)`}</option>)}
        </select>
      )}
      {cuenta && plantilla ? (
        <>
          <span className="flex items-center gap-2 text-xs text-mute">
            <Puntos p={plantilla} /> {getLook(plantilla.look).nombre}
            {plantilla.subtitulos.activo && " · subtítulos"}{plantilla.gancho.activo && " · gancho"}{plantilla.marca.activo && " · marca"}
          </span>
          <button onClick={() => setEditando(true)} className="btn-ghost !py-1.5 text-xs"><Palette size={13} /> Ajustes de la cuenta</button>
        </>
      ) : !cuentas.length ? (
        <Link href="/editar/revisar?s=personas" className="text-xs text-brand-2 hover:underline">Agregar cuentas</Link>
      ) : (
        <span className="text-xs text-mute">Elige una cuenta y se cargan sus preconfiguraciones.</span>
      )}
      {editando && cuenta && plantilla && (
        <EditorPlantilla espacio={espacio} cuenta={cuenta} plantilla={plantilla} onClose={() => setEditando(false)}
          onGuardada={() => {}} guardar={(p) => guardarPlantilla(cuenta.id, p)} />
      )}
    </div>
  );
}

/** Botón «Guardar como preconfiguración de @cuenta» para las opciones de una herramienta. */
export function GuardarPreconfig({ herramienta, valores, disabled }: { herramienta: Herramienta; valores: Record<string, unknown>; disabled?: boolean }) {
  const { cuenta, guardarPreconfig, faltaSql } = useCuenta();
  const [estado, setEstado] = useState<"" | "guardando" | "ok" | "error">("");
  if (!cuenta) return null;
  const guardar = async () => {
    setEstado("guardando");
    try { await guardarPreconfig(herramienta, valores); setEstado("ok"); } catch { setEstado("error"); }
  };
  return (
    <button onClick={guardar} disabled={disabled || faltaSql || estado === "guardando"} className="btn-ghost !py-1.5 text-xs"
      title="La próxima vez que elijas esta cuenta, estas opciones se cargan solas">
      {estado === "guardando" ? <Loader2 size={13} className="animate-spin" /> : estado === "ok" ? <CheckCircle2 size={13} className="text-emerald-400" /> : <Save size={13} />}
      {estado === "ok" ? `Guardado para @${cuenta.handle}` : estado === "error" ? "No se pudo guardar · reintentar" : `Guardar opciones para @${cuenta.handle}`}
    </button>
  );
}
