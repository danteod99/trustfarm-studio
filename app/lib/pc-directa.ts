// Envío directo de videos desde el navegador a TrustFarm Desktop en las PCs de la granja.
// Los archivos viajan directo del navegador a la PC del usuario (sin pasar por la nube).

export interface PcDirecta {
  id: string;
  nombre: string;
  url: string;
  token: string;
  carpeta_base?: string;
}

export interface DestinoPc {
  pcId: string;
  subcarpeta: string;
}

export interface PingPcResult {
  ok: boolean;
  nombre: string;
  carpeta: string;
  version?: string;
  error?: string;
}

export interface ResultadoEnvioPc {
  ok: boolean;
  archivo: string;
  carpeta: string;
  rutaRelativa: string;
  bytes: number;
}

const PREFIX = "tfpc1:";
const LS_PCS = "studio.pcs.v1";
const LS_DESTINOS = "studio.pcs.destinos.v1";

/** Valida que la URL sea HTTPS o local (127.0.0.1 / localhost). */
export function validarUrlPc(raw: string): string | null {
  const s = raw.trim().replace(/\/+$/, "");
  if (!s) return null;
  let u: URL;
  try {
    u = new URL(s);
  } catch {
    return null;
  }
  const isHttps = u.protocol === "https:";
  const isLocal = u.protocol === "http:" && (u.hostname === "127.0.0.1" || u.hostname === "localhost");
  if (!isHttps && !isLocal) return null;
  return u.origin + u.pathname.replace(/\/+$/, "");
}

function decodeBase64Url(input: string): string | null {
  const norm = input.replace(/-/g, "+").replace(/_/g, "/");
  const pad = norm.length % 4 === 0 ? "" : "=".repeat(4 - (norm.length % 4));
  try {
    if (typeof atob === "function") {
      const bin = atob(norm + pad);
      const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
      return new TextDecoder().decode(bytes);
    }
    return Buffer.from(norm + pad, "base64").toString("utf8");
  } catch {
    return null;
  }
}

/** Parsea el código de conexión `tfpc1:...` copiado desde TrustFarm Desktop. */
export function parseCodigoConexion(raw: string): { nombre: string; url: string; token: string } | null {
  const trimmed = raw.trim();
  if (!trimmed.startsWith(PREFIX)) return null;
  const decoded = decodeBase64Url(trimmed.slice(PREFIX.length).trim());
  if (!decoded) return null;
  try {
    const obj = JSON.parse(decoded) as Record<string, unknown>;
    const url = validarUrlPc(typeof obj.u === "string" ? obj.u : "");
    const token = typeof obj.t === "string" ? obj.t.trim() : "";
    const nombre = (typeof obj.n === "string" ? obj.n.trim() : "").slice(0, 80) || "PC de granja";
    if (!url || token.length < 16) return null;
    return { nombre, url, token };
  } catch {
    return null;
  }
}

/** Limpia la subcarpeta relativa destino (ej. `@cuenta` o `persona/@cuenta`). */
export function normalizarSubcarpeta(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/\\/g, "/")
    .split("/")
    .map((seg) => seg.trim().replace(/[<>:"|?*]/g, "_").replace(/^\.+|\.+$/g, ""))
    .filter((seg) => seg && seg !== "." && seg !== "..")
    .slice(0, 4);
  return cleaned.join("/");
}

export function normalizarDestinoPc(raw: unknown): DestinoPc | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Record<string, unknown>;
  const pcId = typeof r.pcId === "string" ? r.pcId.trim().slice(0, 80) : "";
  if (!pcId) return undefined;
  const subcarpeta = normalizarSubcarpeta(typeof r.subcarpeta === "string" ? r.subcarpeta : "");
  return { pcId, subcarpeta };
}

/** Mezcla lista remota (Supabase) y respaldo local sin duplicar por URL/ID. */
export function mezclarPcs(remotas: PcDirecta[], locales: PcDirecta[]): PcDirecta[] {
  const byId = new Map<string, PcDirecta>();
  for (const p of [...locales, ...remotas]) {
    if (p?.id && p?.url && p?.token) byId.set(p.id, p);
  }
  return [...byId.values()];
}

export function leerPcsLocal(): PcDirecta[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = JSON.parse(localStorage.getItem(LS_PCS) || "[]");
    return Array.isArray(raw) ? raw.filter((x) => x?.id && x?.url && x?.token) : [];
  } catch {
    return [];
  }
}

export function guardarPcsLocal(pcs: PcDirecta[]) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(LS_PCS, JSON.stringify(pcs));
  } catch {
    // ignore quota errors
  }
}

export function leerDestinosLocal(): Record<string, DestinoPc> {
  if (typeof window === "undefined") return {};
  try {
    const raw = JSON.parse(localStorage.getItem(LS_DESTINOS) || "{}");
    return raw && typeof raw === "object" ? raw : {};
  } catch {
    return {};
  }
}

export function guardarDestinoLocal(cuentaId: string, destino: DestinoPc | undefined) {
  if (typeof window === "undefined") return;
  const map = leerDestinosLocal();
  if (destino) map[cuentaId] = destino;
  else delete map[cuentaId];
  try {
    localStorage.setItem(LS_DESTINOS, JSON.stringify(map));
  } catch {
    // ignore quota errors
  }
}

export async function cargarPcsDisponibles(): Promise<{ pcs: PcDirecta[]; faltaSql: boolean }> {
  const locales = leerPcsLocal();
  try {
    const r = await fetch("/api/crm/pcs", { cache: "no-store" });
    if (!r.ok) return { pcs: locales, faltaSql: false };
    const d = await r.json().catch(() => ({}));
    const remotas = Array.isArray(d.pcs) ? (d.pcs as PcDirecta[]) : [];
    const merged = mezclarPcs(remotas, d.faltaSql ? locales : []);
    if (!d.faltaSql && remotas.length) guardarPcsLocal(remotas);
    return { pcs: d.faltaSql ? merged : remotas, faltaSql: Boolean(d.faltaSql) };
  } catch {
    return { pcs: locales, faltaSql: false };
  }
}

export async function probarPc(pc: Pick<PcDirecta, "url" | "token">, timeoutMs = 6000): Promise<PingPcResult> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`${pc.url.replace(/\/+$/, "")}/api/ping`, {
      method: "GET",
      headers: { Authorization: `Bearer ${pc.token}` },
      signal: ctrl.signal,
    });
    const d = await res.json().catch(() => ({}));
    if (res.status === 401) {
      return { ok: false, nombre: "", carpeta: "", error: "Clave rechazada por la PC. Vuelve a pegar el código de conexión." };
    }
    if (!res.ok || !d.ok) {
      return { ok: false, nombre: "", carpeta: "", error: d.error || "La PC no respondió correctamente." };
    }
    return { ok: true, nombre: d.nombre || "", carpeta: d.carpeta || "", version: d.version };
  } catch {
    return {
      ok: false,
      nombre: "",
      carpeta: "",
      error: "No se pudo conectar con la PC. Verifica que tu red privada esté activa y TrustFarm Desktop abierto.",
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function listarCarpetasPc(pc: Pick<PcDirecta, "url" | "token">): Promise<string[]> {
  try {
    const res = await fetch(`${pc.url.replace(/\/+$/, "")}/api/carpetas`, {
      method: "GET",
      headers: { Authorization: `Bearer ${pc.token}` },
    });
    if (!res.ok) return [];
    const d = await res.json().catch(() => ({}));
    return Array.isArray(d.carpetas) ? d.carpetas.filter((x: unknown) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export function enviarVideoAPc(
  pc: Pick<PcDirecta, "nombre" | "url" | "token">,
  opts: {
    blob: Blob;
    nombre: string;
    subcarpeta?: string;
    titulo?: string;
    caption?: string;
    onPct?: (pct: number) => void;
  },
): Promise<ResultadoEnvioPc> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const url = `${pc.url.replace(/\/+$/, "")}/api/video`;
    xhr.open("POST", url, true);
    xhr.setRequestHeader("Authorization", `Bearer ${pc.token}`);
    xhr.setRequestHeader("Content-Type", opts.blob.type || "video/mp4");
    xhr.setRequestHeader("X-Video-Name", encodeURIComponent(opts.nombre || "video.mp4"));
    xhr.setRequestHeader("X-Video-Folder", encodeURIComponent(normalizarSubcarpeta(opts.subcarpeta || "")));
    xhr.setRequestHeader("X-Video-Title", encodeURIComponent((opts.titulo || "").trim()));
    xhr.setRequestHeader("X-Video-Caption", encodeURIComponent((opts.caption || "").trim()));

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && opts.onPct) {
        opts.onPct(Math.min(99, Math.round((ev.loaded / ev.total) * 100)));
      }
    };
    xhr.onerror = () => {
      reject(new Error(`No se pudo conectar con ${pc.nombre}. Revisa tu red privada y TrustFarm Desktop.`));
    };
    xhr.ontimeout = () => {
      reject(new Error(`Tiempo agotado al enviar a ${pc.nombre}.`));
    };
    xhr.onload = () => {
      const d = (() => {
        try { return JSON.parse(xhr.responseText || "{}"); } catch { return {}; }
      })();
      if (xhr.status === 401) {
        reject(new Error(`Clave rechazada por ${pc.nombre}. Vuelve a pegar el código de conexión.`));
        return;
      }
      if (xhr.status >= 200 && xhr.status < 300 && d.ok) {
        opts.onPct?.(100);
        resolve(d as ResultadoEnvioPc);
        return;
      }
      reject(new Error(d.error || `Error al guardar en ${pc.nombre} (HTTP ${xhr.status}).`));
    };
    xhr.send(opts.blob);
  });
}
