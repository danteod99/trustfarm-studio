# Diseño: Edición de video en la nube con VPS dedicado (`trustclip` + `trustfarm-studio`)

**Fecha:** 2026-12-14  
**Estado:** Aprobado por Dante Oliveros  
**Enfoque elegido:** Enfoque A — Un solo VPS dedicado con Docker Compose + Caddy (`video.trustfarm.online`) corriendo el repositorio `trustclip` con **2 colas de workers separadas** por `TIPOS_TRABAJO`.

---

## 1. Problema y objetivo

Hoy las herramientas locales de `/editar` (**Variaciones únicas**, **Editor de cortos**, **Crear por cuenta** y **Unir escenas**) corren en el navegador con una sola instancia `ffmpeg.wasm` (`app/lib/video/engine.ts`) y guardan estado/blobs dentro de cada página React. Al navegar a otro editor o cerrar la pestaña, el trabajo se corta y se pierden los resultados.

**Objetivo:** mover el procesamiento al servidor (**VPS dedicado con FFmpeg nativo multihilo**) en fases —empezando por **Variaciones únicas** (Fase 1) y sumando **Cortos**, **Crear por cuenta** y **Unir escenas** (Fase 2)— para que:
1. El usuario pueda cambiar de editor, cerrar la pestaña o usar otro dispositivo sin cortar el proceso.
2. El render sea 5×–10× más rápido (FFmpeg nativo multihilo).
3. El panel izquierdo (`MenuEditar`) muestre en vivo el avance de los trabajos activos en segundo plano.

---

## 2. Arquitectura de infraestructura (VPS + Docker Compose)

- **Servidor recomendado:** Hetzner Cloud **CPX31** (4 vCPU AMD / 8 GB RAM / 160 GB SSD) o **CPX41** (8 vCPU / 16 GB RAM / 240 GB SSD).
- **Subdominio:** `video.trustfarm.online` (registro DNS `A` → IP del VPS) con **Caddy** para HTTPS automático y subidas streaming sin cortes.
- **Contenedores en `docker-compose.yml` compartiendo volumen `trustclip_data:/data/trustclip`:**
  - `caddy`: proxy reverso HTTPS (`video.trustfarm.online` → `api:8000`).
  - `api` (`server.py`, `RUN_WORKER=0`): recibe subidas directas `PUT /upload/{job_id}` con `x-upload-token` de un solo uso y `/health`.
  - `worker-rapido` (`TIPOS_TRABAJO=variaciones,cortos,por-cuenta,unir`, `WORKER_CONCURRENCY=2`): procesa ediciones rápidas sin quedar nunca bloqueado por videos largos.
  - `worker-pesado` (`TIPOS_TRABAJO=clips`, `WORKER_CONCURRENCY=1`): procesa Multiclipping largo. *(Los trabajos `perfil,descargar` de TikTok/IG pueden seguir en la Mac mini con IP residencial).*
- **Limpieza:** el video subido en `/data/trustclip/inbox/<job_id>` se borra al finalizar el job; los resultados viven 48 h en Supabase Storage (`clips/out/<job_id>/`).

---

## 3. Flujo de datos — Fase 1: Variaciones únicas

Reutiliza la tabla `clip_jobs` existente en Supabase (`options.tipo = "variaciones"`), sin migraciones SQL nuevas:

1. **Crear trabajo (`POST /api/editar/variaciones`):**
   - Verifica sesión, estado **Pro** (`esPro`) o saldo en créditos y tope diario.
   - Cobra créditos si corresponde (ver §4) con `chargeCredits` + `cobro` para reembolso automático ante fallo (`reembolsarClip`).
   - Inserta fila en `clip_jobs` con `status = "subiendo"`, `upload_token` (un solo uso) y `options`:
     - `tipo: "variaciones"`, `numVars` (1–50), `subsOn`, `pantallaOn`, `pantalla`, `logoPos`, `logo_b64` (opcional, ≤500 KB), `plantilla` (opcional: look/zoom/velocidad/subtítulos/marca de agua de la cuenta elegida), `origen: "trustfarm"`, `cobro`.
   - Devuelve `{ job, uploadUrl, uploadToken }`.
2. **Subida directa al VPS (`PUT https://video.trustfarm.online/upload/{job_id}`):**
   - El navegador sube el MP4/MOV directamente al VPS con barra de progreso real (`XMLHttpRequest`).
   - Al completar, `server.py` marca `status = "pendiente"` y borra `upload_token`. **A partir de aquí el navegador puede cambiar de ruta o cerrarse.**
3. **Procesamiento nativo en `worker-rapido` (`engine/variaciones.py`):**
   - Aplica la misma lógica de perfiles (`color, brillo, contraste, saturación, gamma, tono, volumen, zoom, velocidad`) que `app/lib/video/profiles.ts`.
   - Si `subsOn`: revisa pista de subtítulos embebidos (y opcional detección), transcribe con **Groq Whisper** (`transcribe_groq.py`) y genera el `.ass` con fuente `Anton` (respetando la plantilla de cuenta si aplica).
   - Aplica logo PNG en `tl/tr/bl/br` y, si `pantallaOn`, compone sobre `screen-templates/` (mismo motor que `engine/perfil.py`).
   - **Publicación incremental:** tras cada variación `1..N`, sube el MP4 al bucket `clips` (`out/<job_id>/<nombre>.mp4`) y actualiza `clip_jobs.progress` (`"Variación i/N"`) + `clip_jobs.result.items`, permitiendo ver las vistas previas en teléfono a medida que salen.
4. **Consulta, historial y reembolsos (`GET /api/editar/variaciones` y `DELETE /api/editar/variaciones/[id]`):**
   - Lista los últimos 30 trabajos de variaciones del usuario (48 h de retención), ejecuta `reembolsarClip` automático si alguno falló, y oculta `logo_b64` en la respuesta.
   - `GET /api/editar/activos`: resumen liviano de trabajos `pendiente`/`procesando` por herramienta para el indicador global en `MenuEditar`.

---

## 4. Acceso, cobro y límites diarios

- **Admins:** 0 créditos, sin tope diario.
- **Usuarios Pro (`esPro`):** **0 créditos** por el render en VPS, tope **20 lotes/día**. Si activan subtítulos IA (`subsOn`), se cobran los créditos de IA actuales (`EDITAR_PRECIOS.transcripcion = 30`).
- **Usuarios sin Pro:** **10 créditos (US$0.10)** por lote en VPS (`EDITAR_PRECIOS.variacionesNube`), tope **5 lotes/día**, más créditos de IA si activan subtítulos.
- **Reembolso automático:** si el trabajo termina en `status = "error"`, se devuelven todos los créditos cobrados en ese lote (`reembolsarClip`).

---

## 5. Estrategia de pruebas y fases

- **Fase 1 (esta implementación):**
  - `trustclip`: `engine/variaciones.py`, integración en `worker.py` y `server.py` (`RUN_WORKER`, CORS `trustfarm.online`), `docker-compose.yml`, `Caddyfile`, `.env.vps.example`, `scripts/setup-vps.sh`, pruebas automatizadas en `test_variaciones.py` (incluyendo render FFmpeg real sobre video sintético).
  - `trustfarm-studio`: `app/lib/editar.ts`, `app/lib/variaciones-nube.ts` (validación y cálculo de cobro puro + tests unitarios), `/api/editar/variaciones`, `/api/editar/variaciones/[id]`, `/api/editar/activos`, actualización de `MenuEditar.tsx` y `Variaciones.tsx`.
  - Verificación: `pytest` en `trustclip`, `npm test` + `npx tsc --noEmit` + `npm run build` en `trustfarm-studio`.
- **Fase 2 (próxima iteración sobre la misma infraestructura):**
  - `tipo = "cortos"`, `tipo = "por-cuenta"` y `tipo = "unir"` (con subida multi-archivo).
