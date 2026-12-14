// Descarga de videos individuales de TikTok e Instagram por URL (sin marca de agua).
// Corre en el worker trustclip como un trabajo de `clip_jobs` con options.tipo = "descargar".
// Funciones puras sin red ni IO para validación estricta de hosts (evita SSRF) y pruebas unitarias.

import { normalizarVariacion, normalizarVersiones, type Dispositivo, type EstiloMarco, type Variacion } from "./variacion.ts";

export type RedSocial = "tiktok" | "instagram";

const TIKTOK_HOSTS = new Set(["tiktok.com", "www.tiktok.com", "m.tiktok.com", "vm.tiktok.com", "vt.tiktok.com"]);
const IG_HOSTS = new Set(["instagram.com", "www.instagram.com", "m.instagram.com"]);

export interface UrlSocial {
  red: RedSocial;
  url: string;
  /** Etiqueta legible para mostrar en la lista de descargas (p. ej. "TikTok · @usuario" o "Instagram Reel"). */
  etiqueta: string;
}

/**
 * Valida y limpia un link individual de video de TikTok o Instagram (Reel/post/TV).
 * Devuelve null si no corresponde a un host oficial o si es un enlace de perfil sin video.
 */
export function parsearUrlSocial(raw: unknown): UrlSocial | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 500) return null;
  let u: URL;
  try {
    u = new URL(trimmed);
  } catch {
    return null;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  const host = u.hostname.toLowerCase();
  const path = u.pathname.replace(/\/+$/, "");

  if (TIKTOK_HOSTS.has(host)) {
    // Links cortos oficiales: https://vm.tiktok.com/ZM.../ o https://vt.tiktok.com/ZS.../
    if (host === "vm.tiktok.com" || host === "vt.tiktok.com") {
      const m = path.match(/^\/([A-Za-z0-9_-]{5,32})$/);
      if (!m) return null;
      return { red: "tiktok", url: `https://${host}/${m[1]}/`, etiqueta: "TikTok · video" };
    }
    // Link corto en dominio principal: https://www.tiktok.com/t/ZP.../
    const mShort = path.match(/^\/t\/([A-Za-z0-9_-]{5,32})$/);
    if (mShort) {
      return { red: "tiktok", url: `https://www.tiktok.com/t/${mShort[1]}/`, etiqueta: "TikTok · video" };
    }
    // Link completo: https://www.tiktok.com/@usuario/video/1234567890
    const mFull = path.match(/^\/@([A-Za-z0-9._]{1,48})\/video\/(\d{6,25})$/);
    if (mFull) {
      return {
        red: "tiktok",
        url: `https://www.tiktok.com/@${mFull[1]}/video/${mFull[2]}`,
        etiqueta: `TikTok · @${mFull[1]}`,
      };
    }
    // Link móvil sin handle: https://m.tiktok.com/v/1234567890.html o /video/1234567890
    const mMob = path.match(/^\/(?:v|video)\/(\d{6,25})(?:\.html)?$/);
    if (mMob) {
      return { red: "tiktok", url: `https://www.tiktok.com/video/${mMob[1]}`, etiqueta: "TikTok · video" };
    }
    return null;
  }

  if (IG_HOSTS.has(host)) {
    // Formatos válidos: /reel/<code>, /reels/<code>, /p/<code>, /tv/<code> o /<user>/reel/<code>
    const m = path.match(/^(?:\/([A-Za-z0-9._]{1,48}))?\/(reel|reels|p|tv)\/([A-Za-z0-9_-]{5,40})$/i);
    if (!m) return null;
    const user = m[1];
    const kind = m[2].toLowerCase() === "reels" ? "reel" : m[2].toLowerCase();
    const code = m[3];
    return {
      red: "instagram",
      url: `https://www.instagram.com/${kind}/${code}/`,
      etiqueta: user ? `Instagram · @${user}` : `Instagram · ${kind === "reel" ? "Reel" : "post"}`,
    };
  }

  return null;
}

export interface OpcionesDescargar {
  tipo: "descargar";
  red: RedSocial;
  url: string;
  variacion: Variacion | null;
  pantalla?: Dispositivo;
  estilo?: EstiloMarco;
  versiones?: number;
}

/** Normaliza lo que manda el navegador para bajar un link individual de TikTok o Instagram. */
export function opcionesDescargar(body: Record<string, unknown>): { opciones: OpcionesDescargar; etiqueta: string } | null {
  const parsed = parsearUrlSocial(body.url);
  if (!parsed) return null;
  const versiones = normalizarVersiones(body.versiones);
  const { variacion, pantalla, estilo } = normalizarVariacion(body);
  return {
    etiqueta: parsed.etiqueta,
    opciones: {
      tipo: "descargar",
      red: parsed.red,
      url: parsed.url,
      variacion,
      ...(pantalla ? { pantalla } : {}),
      ...(estilo ? { estilo } : {}),
      ...(versiones > 1 ? { versiones } : {}),
    },
  };
}
