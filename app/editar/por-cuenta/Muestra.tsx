"use client";

import { COLORES, TAMANOS, cssFiltro, getLook, hexDe, type Plantilla } from "@/app/lib/plantillas";

// Muestras visuales de una plantilla: así el editor ve los colores de cada cuenta de un vistazo.

const FONDO = "linear-gradient(160deg,#f59e0b 0%,#ef4444 30%,#a855f7 60%,#0ea5e9 100%)";

/** Cuadrito con el look de la cuenta + puntos del color del gancho y de los subtítulos. */
export function Puntos({ p, className = "" }: { p: Plantilla; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1 ${className}`} title={`Look: ${getLook(p.look).nombre}`}>
      <span className="h-3.5 w-3.5 rounded-[4px] ring-1 ring-white/20" style={{ background: FONDO, filter: cssFiltro(getLook(p.look)) }} />
      {p.gancho.activo && <span className="h-2 w-2 rounded-full ring-1 ring-black/40" style={{ background: hexDe(p.gancho.color) }} />}
      {p.subtitulos.activo && <span className="h-2 w-2 rounded-full ring-1 ring-black/40" style={{ background: hexDe(p.subtitulos.color) }} />}
    </span>
  );
}

/** Vista 9:16 aproximada de cómo sale un video con la plantilla (con un clip de muestra si hay). */
export function Pantallita({ p, handle, src, gancho = "Así se ve tu gancho", className = "" }: {
  p: Plantilla; handle: string; src?: string | null; gancho?: string; className?: string;
}) {
  const filtro = cssFiltro(getLook(p.look));
  const tam = TAMANOS[p.subtitulos.tamano];
  return (
    <div className={`relative aspect-[9/16] w-full overflow-hidden rounded-xl bg-black ${className}`} style={{ containerType: "size" }}>
      {src ? (
        <video src={src} muted loop autoPlay playsInline className="absolute inset-0 h-full w-full object-cover" style={{ filter: filtro, transform: `scale(${p.zoom})` }} />
      ) : (
        <div className="absolute inset-0" style={{ background: FONDO, filter: filtro, transform: `scale(${p.zoom})` }} />
      )}
      {p.gancho.activo && (
        <p
          className="absolute inset-x-[7%] top-[9%] text-center font-[Anton,Impact,sans-serif] uppercase leading-tight"
          style={{
            color: hexDe(p.gancho.color), fontSize: "5cqh",
            ...(p.gancho.fondo ? { background: "rgba(0,0,0,.7)", padding: "0.3em 0.4em", borderRadius: 4 } : { textShadow: "0 0 3px #000, 0 2px 6px #000" }),
          }}
        >
          {gancho}
        </p>
      )}
      {p.subtitulos.activo && (
        <p
          className={`absolute inset-x-[8%] text-center font-[Anton,Impact,sans-serif] uppercase ${p.subtitulos.posicion === "centro" ? "top-1/2 -translate-y-1/2" : "bottom-[12%]"}`}
          style={{ color: hexDe(p.subtitulos.color), fontSize: `${tam * 100}cqh`, textShadow: "0 0 3px #000, 0 2px 5px #000" }}
        >
          Así se ven los subtítulos
        </p>
      )}
      {p.marca.activo && (
        <p className="absolute right-[4%] bottom-[30%] text-white/70" style={{ fontSize: "2.2cqh", textShadow: "0 1px 3px #000" }}>
          {p.marca.texto || `@${handle}`}
        </p>
      )}
    </div>
  );
}

/** Fila de colores para elegir. */
export function Colores({ valor, onChange, disabled }: { valor: string; onChange: (id: Plantilla["gancho"]["color"]) => void; disabled?: boolean }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {COLORES.map((c) => (
        <button
          key={c.id} type="button" onClick={() => onChange(c.id)} disabled={disabled} title={c.nombre} aria-label={c.nombre}
          className={`h-7 w-7 rounded-full ring-offset-2 ring-offset-panel transition ${valor === c.id ? "ring-2 ring-brand-2" : "ring-1 ring-line hover:ring-mute"}`}
          style={{ background: c.hex }}
        />
      ))}
    </div>
  );
}
