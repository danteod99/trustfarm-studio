// Plantillas por cuenta (Editar → Crear por cuenta): cada cuenta guarda su look (color, zoom, velocidad), su gancho,
// sus subtítulos, su marca de agua y su caption. El editor sube los clips, elige las cuentas y cada video sale con la
// plantilla de su cuenta. Funciones puras (tests/plantillas.test.ts); se guardan en farm_accounts.plantilla (SQL 20).

import type { Profile } from "./video/profiles.ts";
import { FONTS_DIR, FONT_NAME, assEscape, assTime, captionLines, type SubSegment, type SubWord } from "./video/ass.ts";
import { TONOS, type Idioma } from "./granja-ganchos.ts";
import { normalizarDestinoPc, type DestinoPc } from "./pc-directa.ts";

export { FONTS_DIR };

// ---------------------------------------------------------------- looks de color

export interface Look { id: string; nombre: string; perfil: Profile }

/** Looks dentro de rangos seguros (no se nota «filtro»; sí cambia la huella del video). */
export const LOOKS: Look[] = [
  { id: "natural", nombre: "Natural", perfil: { br: 0.01, co: 1.02, sa: 1.04, ga: 1.0, vo: 1.0, hue: 0 } },
  { id: "vivo", nombre: "Vivo", perfil: { br: 0.02, co: 1.08, sa: 1.18, ga: 0.97, vo: 1.02, hue: 2 } },
  { id: "suave", nombre: "Suave", perfil: { br: 0.03, co: 0.92, sa: 0.9, ga: 1.04, vo: 0.97, hue: -1 } },
  { id: "contraste", nombre: "Contraste", perfil: { br: -0.01, co: 1.12, sa: 1.06, ga: 0.94, vo: 1.03, hue: 0 } },
  { id: "brillante", nombre: "Brillante", perfil: { br: 0.06, co: 1.03, sa: 1.08, ga: 0.95, vo: 0.98, hue: 1 } },
  { id: "oscuro", nombre: "Oscuro", perfil: { br: -0.05, co: 1.06, sa: 0.96, ga: 1.06, vo: 1.04, hue: -2 } },
  { id: "tono-a", nombre: "Tono cálido", perfil: { br: 0.02, co: 1.04, sa: 1.1, ga: 0.98, vo: 0.99, hue: -7 } },
  { id: "tono-b", nombre: "Tono frío", perfil: { br: 0.0, co: 1.05, sa: 0.94, ga: 1.02, vo: 1.01, hue: 7 } },
];

export const getLook = (id: string) => LOOKS.find((l) => l.id === id) ?? LOOKS[0];

/** Filtro CSS aproximado del look, para la muestra en pantalla. */
export function cssFiltro(look: Look): string {
  const p = look.perfil;
  return `brightness(${(1 + p.br * 1.6).toFixed(3)}) contrast(${p.co}) saturate(${p.sa}) hue-rotate(${p.hue}deg)`;
}

// ---------------------------------------------------------------- colores y tamaños de texto

export const COLORES = [
  { id: "blanco", nombre: "Blanco", hex: "#FFFFFF" },
  { id: "amarillo", nombre: "Amarillo", hex: "#FFE14D" },
  { id: "cian", nombre: "Cian", hex: "#22D3EE" },
  { id: "rosa", nombre: "Rosa", hex: "#FF5FA2" },
  { id: "verde", nombre: "Verde", hex: "#4ADE80" },
  { id: "naranja", nombre: "Naranja", hex: "#FF9F43" },
] as const;
export type ColorId = (typeof COLORES)[number]["id"];
export const hexDe = (id: string) => COLORES.find((c) => c.id === id)?.hex ?? "#FFFFFF";

/** #RRGGBB → color ASS &H00BBGGRR (opaco). */
export function assColor(hex: string, alpha = "00"): string {
  const h = hex.replace("#", "").padEnd(6, "F").slice(0, 6).toUpperCase();
  return `&H${alpha}${h.slice(4, 6)}${h.slice(2, 4)}${h.slice(0, 2)}`;
}

export const TAMANOS = { s: 0.038, m: 0.045, l: 0.054 } as const;
export type Tamano = keyof typeof TAMANOS;

// ---------------------------------------------------------------- plantilla

/** Herramientas de Editar que guardan su preconfiguración por cuenta (opciones de cada una). */
export const HERRAMIENTAS = ["variaciones", "cortos", "clips", "perfil", "envivo"] as const;
export type Herramienta = (typeof HERRAMIENTAS)[number];
/** Tope del JSON de todas las preconfiguraciones (el estilo de clips puede traer un logo en base64). */
export const MAX_PRECONFIG = 700_000;

export interface Plantilla {
  look: string;
  /** Zoom/recorte leve fijo de la cuenta (1.00–1.06). */
  zoom: number;
  /** Velocidad fija de la cuenta (0.97–1.03). */
  velocidad: number;
  gancho: { activo: boolean; tono: string; idioma: Idioma; color: ColorId; fondo: boolean; segundos: number };
  subtitulos: { activo: boolean; color: ColorId; tamano: Tamano; posicion: "abajo" | "centro" };
  marca: { activo: boolean; texto: string };
  caption: { base: string; hashtags: string };
  /** Opciones guardadas de cada herramienta para esta cuenta (cada herramienta las valida al cargarlas). */
  herramientas: Partial<Record<Herramienta, Record<string, unknown>>>;
  /** Destino de envío directo a una PC conectada (TrustFarm Desktop). */
  destinoPc?: DestinoPc;
}

/** Hash estable de un texto → [0,1). */
export function hash01(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return ((h >>> 0) % 100000) / 100000;
}

const clamp = (n: unknown, min: number, max: number, def: number) => {
  const x = Number(n);
  return Number.isFinite(x) ? Math.min(max, Math.max(min, x)) : def;
};
const uno = <T extends string>(v: unknown, opciones: readonly T[], def: T): T => (opciones.includes(v as T) ? (v as T) : def);
const texto = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[<>]/g, "").trim().slice(0, max) : "");

/** Plantilla por defecto de una cuenta: look, zoom y velocidad salen de su id (fijos y distintos entre cuentas). */
export function plantillaPorDefecto(cuentaId: string): Plantilla {
  const a = hash01(cuentaId), b = hash01(cuentaId + "z"), c = hash01(cuentaId + "v");
  return {
    look: LOOKS[Math.floor(a * LOOKS.length)].id,
    zoom: Number((1 + Math.floor(b * 6) * 0.01).toFixed(2)),
    velocidad: Number((0.97 + Math.floor(c * 7) * 0.01).toFixed(2)),
    gancho: { activo: false, tono: TONOS[0], idioma: "es", color: "blanco", fondo: false, segundos: 0 },
    subtitulos: { activo: false, color: "amarillo", tamano: "m", posicion: "abajo" },
    marca: { activo: false, texto: "" },
    caption: { base: "", hashtags: "" },
    herramientas: {},
  };
}

/** Solo herramientas conocidas, con objetos planos y sin pasar el tope. */
export function normalizarHerramientas(raw: unknown): Plantilla["herramientas"] {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: Plantilla["herramientas"] = {};
  let total = 0;
  for (const h of HERRAMIENTAS) {
    const v = (raw as Record<string, unknown>)[h];
    if (!v || typeof v !== "object" || Array.isArray(v)) continue;
    const n = JSON.stringify(v).length;
    if (total + n > MAX_PRECONFIG) continue;
    total += n;
    out[h] = v as Record<string, unknown>;
  }
  return out;
}

/** Lo guardado (o lo que manda el navegador) → plantilla completa y válida. */
export function normalizarPlantilla(raw: unknown, cuentaId: string): Plantilla {
  const d = plantillaPorDefecto(cuentaId);
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, Record<string, unknown> | unknown>;
  const g = (r.gancho ?? {}) as Record<string, unknown>;
  const s = (r.subtitulos ?? {}) as Record<string, unknown>;
  const m = (r.marca ?? {}) as Record<string, unknown>;
  const c = (r.caption ?? {}) as Record<string, unknown>;
  const colores = COLORES.map((x) => x.id);
  return {
    look: LOOKS.some((l) => l.id === r.look) ? (r.look as string) : d.look,
    zoom: Number(clamp(r.zoom, 1, 1.06, d.zoom).toFixed(2)),
    velocidad: Number(clamp(r.velocidad, 0.97, 1.03, d.velocidad).toFixed(2)),
    gancho: {
      activo: g.activo === true,
      tono: (TONOS as readonly string[]).includes(g.tono as string) ? (g.tono as string) : d.gancho.tono,
      idioma: uno(g.idioma, ["es", "en", "pt"] as const, "es"),
      color: uno(g.color, colores, d.gancho.color),
      fondo: g.fondo === true,
      segundos: Math.round(clamp(g.segundos, 0, 30, 0)),
    },
    subtitulos: {
      activo: s.activo === true,
      color: uno(s.color, colores, d.subtitulos.color),
      tamano: uno(s.tamano, ["s", "m", "l"] as const, "m"),
      posicion: uno(s.posicion, ["abajo", "centro"] as const, "abajo"),
    },
    marca: { activo: m.activo === true, texto: texto(m.texto, 40) },
    caption: { base: texto(c.base, 1500), hashtags: texto(c.hashtags, 300) },
    herramientas: normalizarHerramientas(r.herramientas),
    ...(normalizarDestinoPc(r.destinoPc) ? { destinoPc: normalizarDestinoPc(r.destinoPc) } : {}),
  };
}

// ---------------------------------------------------------------- ASS de la plantilla

export interface TextosVideo { words?: SubWord[]; segments?: SubSegment[]; gancho?: string; handle: string }

/** Subtítulos + gancho + marca de agua con los estilos de la plantilla. "" si no hay nada que quemar. */
export function assDePlantilla(W: number, H: number, p: Plantilla, t: TextosVideo): string {
  const lines: string[] = [];
  const hook = p.gancho.activo && t.gancho ? assEscape(t.gancho) : "";
  if (hook) {
    const en = p.gancho.segundos > 0 ? p.gancho.segundos : 359999;
    lines.push(`Dialogue: 2,${assTime(0)},${assTime(en)},Hook,,0,0,0,,${hook}`);
  }
  if (p.subtitulos.activo) {
    // El ASS se quema después de cambiar la velocidad: los tiempos del audio original se escalan.
    const v = p.velocidad > 0 ? p.velocidad : 1;
    const words = (t.words ?? []).map((w) => ({ ...w, start: w.start / v, end: w.end / v }));
    const segments = (t.segments ?? []).map((g) => ({ ...g, start: g.start / v, end: g.end / v }));
    for (const l of captionLines(words, segments)) lines.push(`Dialogue: 0,${assTime(l.start)},${assTime(l.end)},Caption,,0,0,0,,${l.text}`);
  }
  const marca = p.marca.activo ? assEscape(p.marca.texto || `@${t.handle}`) : "";
  if (marca) lines.push(`Dialogue: 1,${assTime(0)},${assTime(359999)},Marca,,0,0,0,,${marca}`);
  if (!lines.length) return "";

  const outline = Math.max(2, Math.round(H * 0.0035));
  const capSize = Math.max(22, Math.round(H * TAMANOS[p.subtitulos.tamano]));
  const capAlign = p.subtitulos.posicion === "centro" ? 5 : 2;
  const capMarginV = p.subtitulos.posicion === "centro" ? 0 : Math.round(H * 0.12);
  const hookSize = Math.max(26, Math.round(H * 0.05));
  const hookBorder = p.gancho.fondo ? 3 : 1;
  const hookBack = p.gancho.fondo ? "&H50000000" : "&H96000000";
  const marcaSize = Math.max(16, Math.round(H * 0.022));
  return `[Script Info]
ScriptType: v4.00+
PlayResX: ${W}
PlayResY: ${H}
WrapStyle: 0
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Caption,${FONT_NAME},${capSize},${assColor(hexDe(p.subtitulos.color))},&H00FFFFFF,&H00000000,&H96000000,0,0,0,0,100,100,1,0,1,${outline},2,${capAlign},80,80,${capMarginV},1
Style: Hook,${FONT_NAME},${hookSize},${assColor(hexDe(p.gancho.color))},&H00FFFFFF,&H00000000,${hookBack},0,0,0,0,100,100,1,0,${hookBorder},${outline + 1},2,8,70,70,${Math.round(H * 0.09)},1
Style: Marca,${FONT_NAME},${marcaSize},&H50FFFFFF,&H00FFFFFF,&H80000000,&H00000000,0,0,0,0,100,100,1,0,1,1,0,3,40,40,${Math.round(H * 0.3)},1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
${lines.join("\n")}
`;
}

/** Caption final: el que escribió la IA con el gancho (si hay) o el base de la cuenta, + sus hashtags. */
export function captionFinal(p: Plantilla, ia?: string): string {
  const base = (ia?.trim() || p.caption.base.trim());
  const tags = p.caption.hashtags.trim();
  if (!tags) return base;
  const faltan = tags.split(/\s+/).filter((h) => h.startsWith("#") && !base.toLowerCase().includes(h.toLowerCase()));
  return [base, faltan.join(" ")].filter(Boolean).join("\n\n");
}

/** Qué clip usa cada cuenta: se reparten en orden (cuenta 1 → clip 1, cuenta 2 → clip 2…). */
export const clipDeCuenta = (i: number, nClips: number) => (nClips > 0 ? i % nClips : 0);

/** ¿Hace falta transcribir? (alguna cuenta elegida tiene subtítulos). */
export const necesitaSubs = (ps: Plantilla[]) => ps.some((p) => p.subtitulos.activo);
/** Cuentas que llevan gancho con IA. */
export const conGancho = (ps: Plantilla[]) => ps.filter((p) => p.gancho.activo).length;
