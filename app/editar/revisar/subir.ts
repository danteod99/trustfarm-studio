import { MAX_VIDEO_MB, VIDEO_MIME } from "@/app/lib/crm-core";
import { crmFetch } from "@/app/editar/revisar/tipos";

// Subida de un video a «Revisar y enviar» (lo usan Revisar y el botón «Enviar a la granja» de cada herramienta).

/** PUT directo al bucket con la URL firmada (no pasa por Vercel: sin límite de 4,5 MB) y con progreso. */
export function subirArchivo(url: string, file: Blob, onPct?: (n: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("Content-Type", file.type || "video/mp4");
    xhr.setRequestHeader("x-upsert", "false");
    xhr.upload.onprogress = (e) => e.lengthComputable && onPct?.(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(xhr.status === 413 ? "El archivo es muy grande para el almacenamiento." : `La subida falló (${xhr.status}).`)));
    xhr.onerror = () => reject(new Error("Se cortó la conexión durante la subida."));
    xhr.send(file);
  });
}

/** Tipo de video aceptado (los resultados del navegador a veces vienen sin tipo: se asume MP4). */
export function tipoVideo(file: Blob, nombre = ""): string | null {
  const t = file.type || (/\.mov$/i.test(nombre) ? "video/quicktime" : /\.webm$/i.test(nombre) ? "video/webm" : "video/mp4");
  return (VIDEO_MIME as readonly string[]).includes(t) ? t : null;
}

export interface NuevoEnvio {
  espacio: string;
  archivo: Blob;
  nombre: string;
  personaId: string;
  cuentas: string[];
  caption: string;
  /** Título del video (obligatorio en las herramientas; si falta se usa el nombre del archivo). */
  titulo?: string;
  /** true = aprobar y enviar a la granja ya; false = queda en revisión. */
  aprobar: boolean;
  onPct?: (n: number) => void;
}

/** Registra el video, lo sube, lo marca subido y (si se pide) lo aprueba: queda como entrega para la PC de la granja. */
export async function enviarVideo(e: NuevoEnvio): Promise<string> {
  const tipo = tipoVideo(e.archivo, e.nombre);
  if (!tipo) throw new Error("Formato no válido (MP4, MOV, M4V o WebM).");
  if (e.archivo.size > MAX_VIDEO_MB * 1024 * 1024) throw new Error(`Pesa más de ${MAX_VIDEO_MB} MB.`);
  const d = await crmFetch(e.espacio, "videos", {
    method: "POST",
    json: {
      persona_id: e.personaId, account_ids: e.cuentas, titulo: (e.titulo?.trim() || e.nombre.replace(/\.[^.]+$/, "")).slice(0, 120),
      caption: e.caption, content_type: tipo, bytes: e.archivo.size,
    },
  });
  const blob = e.archivo.type === tipo ? e.archivo : new Blob([e.archivo], { type: tipo });
  await subirArchivo(d.subida.url, blob, e.onPct);
  await crmFetch(e.espacio, `videos/${d.video.id}`, { method: "PATCH", json: { accion: "subido" } });
  if (e.aprobar) await crmFetch(e.espacio, `videos/${d.video.id}`, { method: "PATCH", json: { accion: "aprobar" } });
  return d.video.id as string;
}
