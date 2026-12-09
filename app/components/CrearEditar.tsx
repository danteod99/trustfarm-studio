import Link from "next/link";
import { Scissors, Sparkles } from "lucide-react";

/** Selector Crear (Estudio) | Editar arriba del panel izquierdo: las dos partes funcionan como una sola herramienta. */
export default function CrearEditar({ activo }: { activo: "crear" | "editar" }) {
  const base = "flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold transition";
  return (
    <div className="flex gap-1 rounded-xl border border-line bg-panel-2 p-1">
      <Link href="/estudio" className={`${base} ${activo === "crear" ? "bg-brand text-white shadow" : "text-mute hover:text-ink"}`}>
        <Sparkles size={15} /> Crear
      </Link>
      <Link href="/editar" className={`${base} ${activo === "editar" ? "bg-brand text-white shadow" : "text-mute hover:text-ink"}`}>
        <Scissors size={15} /> Editar
      </Link>
    </div>
  );
}
