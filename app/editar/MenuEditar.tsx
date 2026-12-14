"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Clapperboard, Cloud, Copy, Crown, Film, Inbox, Loader2, Radio, Scissors, Upload, UserRound, Users, UserRoundCog, Wand2 } from "lucide-react";
import CrearEditar from "@/app/components/CrearEditar";
import { useEditar } from "@/app/editar/EditarContexto";

const HERRAMIENTAS = [
  { href: "/editar/variaciones", icon: Copy, label: "Variaciones únicas", sub: "1 video → muchas versiones" },
  { href: "/editar/cortos", icon: Scissors, label: "Editor de cortos", sub: "Sin silencios + subtítulos" },
  { href: "/editar/clips", icon: Clapperboard, label: "Multiclipping", sub: "Video largo → clips" },
  { href: "/editar/unir", icon: Film, label: "Unir escenas", sub: "Escenas de 8 s → historia" },
  { href: "/editar/perfil", icon: UserRound, label: "TikTok e Instagram", sub: "Baja videos o perfiles" },
  { href: "/editar/en-vivo", icon: Radio, label: "Clipeo en vivo", sub: "Clips de un live" },
];

const GRANJA = [
  { s: "por-cuenta", icon: Wand2, label: "Crear por cuenta", href: "/editar/por-cuenta" },
  { s: "videos", icon: Inbox, label: "Enviados y revisión" },
  { s: "personas", icon: Users, label: "Personas y cuentas" },
  { s: "equipo", icon: UserRoundCog, label: "Equipo" },
] as { s: string; icon: typeof Inbox; label: string; href?: string }[];

interface TrabajoActivo {
  id: string;
  tipo: string;
  href: string;
  nombre: string;
  status: string;
  progress: string | null;
}

// Panel izquierdo de Editar (mismo estilo que el del Estudio): subir video, herramientas, trabajos en la nube y la granja.
export default function MenuEditar() {
  const path = usePathname();
  const q = useSearchParams();
  const { pendientes } = useEditar();
  const [activos, setActivos] = useState<TrabajoActivo[]>([]);
  const seccion = q.get("s") ?? "videos";

  const cargarActivos = useCallback(async () => {
    try {
      const r = await fetch("/api/editar/activos");
      if (r.ok) {
        const d = await r.json();
        setActivos(Array.isArray(d.activos) ? d.activos : []);
      }
    } catch { /* sin red */ }
  }, []);

  useEffect(() => {
    cargarActivos();
    const onRefresh = () => { cargarActivos(); };
    window.addEventListener("trustfarm:trabajos-actualizados", onRefresh);
    return () => window.removeEventListener("trustfarm:trabajos-actualizados", onRefresh);
  }, [path, cargarActivos]);

  useEffect(() => {
    if (!activos.length) return;
    const t = setInterval(cargarActivos, 6000);
    return () => clearInterval(t);
  }, [activos.length, cargarActivos]);

  const countPorHref = (href: string) => activos.filter((a) => a.href === href).length;

  const item = (on: boolean) =>
    `flex shrink-0 items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm transition ${
      on ? "bg-brand/15 font-semibold text-ink ring-1 ring-brand/50" : "text-mute hover:bg-panel-2 hover:text-ink"
    }`;

  return (
    <section className="card h-fit space-y-4 border-brand/30 bg-panel/90 p-4 shadow-[0_0_60px_-18px_rgba(34,211,238,0.45)] backdrop-blur lg:sticky lg:top-24 lg:max-h-[calc(100vh-7rem)] lg:overflow-y-auto">
      <CrearEditar activo="editar" />

      <Link href="/editar" className={item(path === "/editar")}>
        <Upload size={16} className="text-brand-2" />
        <span className="flex-1">Subir video</span>
        {pendientes.length > 0 && <span className="rounded-md bg-brand-2/20 px-1.5 text-xs text-brand-2">{pendientes.length}</span>}
      </Link>

      <div>
        <p className="mb-1.5 px-1 text-[11px] font-semibold uppercase tracking-wider text-mute">Herramientas</p>
        <nav className="flex gap-1 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible lg:pb-0">
          {HERRAMIENTAS.map((h) => {
            const on = path.startsWith(h.href);
            const nActivos = countPorHref(h.href);
            return (
              <Link key={h.href} href={h.href} className={item(on)}>
                <h.icon size={16} className={on ? "text-brand-2" : ""} />
                <span className="flex flex-1 flex-col leading-tight">
                  {h.label}
                  <span className="hidden text-[11px] font-normal text-mute lg:block">{h.sub}</span>
                </span>
                {nActivos > 0 && (
                  <span title="Procesando en la nube" className="inline-flex items-center gap-1 rounded-full bg-cyan-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-cyan-300">
                    <Loader2 size={10} className="animate-spin" /> {nActivos}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>
      </div>

      {activos.length > 0 && (
        <div className="hidden rounded-xl border border-cyan-500/30 bg-cyan-500/5 p-2.5 lg:block">
          <p className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-cyan-300">
            <Cloud size={12} /> En segundo plano ({activos.length})
          </p>
          <ul className="space-y-1">
            {activos.slice(0, 4).map((a) => (
              <li key={a.id}>
                <Link href={a.href} className="block rounded-md px-1.5 py-1 text-[11px] transition hover:bg-panel-2">
                  <span className="block truncate font-medium text-ink">{a.nombre}</span>
                  <span className="flex items-center gap-1 text-[10px] text-cyan-300/90">
                    <Loader2 size={9} className="shrink-0 animate-spin" />
                    <span className="truncate">{a.progress || (a.status === "pendiente" ? "En cola" : "Procesando…")}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div>
        <p className="mb-1.5 flex items-center gap-1.5 px-1 text-[11px] font-semibold uppercase tracking-wider text-mute">
          Granja <span className="flex items-center gap-0.5 rounded bg-sky-400/15 px-1 py-px text-[10px] normal-case tracking-normal text-sky-300"><Crown size={9} /> Pro</span>
        </p>
        <nav className="flex gap-1 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible lg:pb-0">
          {GRANJA.map((g) => {
            const on = g.href ? path.startsWith(g.href) : path === "/editar/revisar" && seccion === g.s;
            return (
              <Link key={g.s} href={g.href ?? (g.s === "videos" ? "/editar/revisar" : `/editar/revisar?s=${g.s}`)} className={item(on)}>
                <g.icon size={16} className={on ? "text-brand-2" : ""} /> {g.label}
              </Link>
            );
          })}
        </nav>
        <p className="mt-2 hidden px-1 text-[11px] leading-relaxed text-mute lg:block">
          Lo que envías llega a la PC de la granja (TrustFarm Desktop), al bucle de cada persona.
        </p>
      </div>
    </section>
  );
}
