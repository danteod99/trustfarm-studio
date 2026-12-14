# Diseño: Descarga TikTok/Instagram + Agente Director IA (100 % Gemini)

Fecha: 2026-12-14

## Objetivo
Permitir en TrustFarm Studio:
1. Descargar videos individuales (por link) y perfiles completos de **TikTok e Instagram** sin marca de agua, con opción de usarlos directo como referencia para IA, llevarlos a Editar o enviarlos a la granja.
2. Integrar el **Agente Director IA** (`/estudio/director`), 100 % potenciado por **Gemini** (sin Claude), siguiendo la metodología de `director-veo3` y `realista-bot`: analiza el video de referencia (imagen + audio), genera Biblia fija y guion editable por escenas, aprueba imagen base por escena y anima cada escena con los modelos existentes de Studio.

## Arquitectura

### 1. Descargas TikTok e Instagram (`trustfarm-studio` + `trustclip`)
- **Validación pura** (`app/lib/descarga-social.ts`): whitelist de hosts de TikTok (`tiktok.com`, `vm.tiktok.com`, `vt.tiktok.com`) e Instagram (`instagram.com` `/reel/`, `/reels/`, `/p/`, `/tv/`).
- **Perfiles TikTok e Instagram** (`app/lib/perfil.ts` + `app/api/editar/perfil/route.ts`): campo opcional `red: "tiktok" | "instagram"` (por defecto `"tiktok"`, 100 % retrocompatible con bucles y jobs previos).
- **Links individuales** (`app/api/editar/descargar/route.ts`): crea trabajos en `clip_jobs` con `options.tipo = "descargar"`, `red`, `url`, variación opcional. Reutiliza `/api/editar/clips/[id]` (firmas, detalle, borrado) y `reembolsarClip`.
- **UI** (`/editar/perfil` → «TikTok e Instagram»): dos pestañas («Link de video» y «Perfil completo»). Cada video descargado ofrece: Descargar MP4, **Usar como referencia IA** (`/estudio/director?ref=<jobId>&clip=<idx>`), Llevar a Editar y Enviar a la granja.
- **Worker `trustclip` (`engine/social.py` + `worker.py`)**: procesa `tipo = "descargar"` y `tipo = "perfil"` (TikTok + Instagram con soporte opcional `IG_COOKIES_FILE`). Errores de privacidad/login devuelven mensaje claro y reembolso automático en Studio.

### 2. Director IA (`/estudio/director`, 100 % Gemini)
- **Entrada de referencia:**
  - Link descargado desde `/editar/perfil` o pegado directo en `/estudio/director` (encola `POST /api/editar/descargar` y hace polling).
  - Subida directa de MP4 a Supabase Storage (`ai-media/director/<userId>/<id>.mp4`, máx. 80 MB) vía URL firmada (`POST /api/director/subir`).
  - Modo idea libre (sin video de referencia) opcional.
- **Motor Gemini** (`app/lib/director-ia.ts` + `app/lib/providers/gemini-director.ts`):
  - Sube el MP4 a la Gemini File API (resumable upload), espera estado `ACTIVE`, invoca `gemini-2.5-flash` (configurable vía `GEMINI_DIRECTOR_MODEL`) con Structured Outputs JSON y borra el archivo de Gemini al finalizar.
  - System prompt basado en `director-veo3` + `realista-bot`: análisis del original + Biblia fija (personaje, escenario, estilo, objetos clave, bloque de realismo con luz direccional/sombras/imperfecciones, negativos) + escenas de 6–8 s con `prompt_imagen` y `prompt_video` (8 componentes en inglés, diálogo en español entre comillas con `says:` y acento definido ≤20 palabras, posición explícita de cámara, sin subtítulos inventados, sin equipo de filmación en cuadro, continuidad entre escenas).
- **Flujo paso a paso con control de costo:**
  - `POST /api/director/analizar` → cobra 20 créditos (reembolso si falla), guarda proyecto en `ai_director_projects`.
  - `GET/PATCH/DELETE /api/director/[id]` → carga proyecto + estado actualizado de sus `ai_generations`, permite editar Biblia y prompts de escenas.
  - `POST /api/director/[id]/escena` → genera imagen inicial o anima una escena llamando a `startGeneration()` del catálogo existente (o adjunta foto propia del usuario).
  - Al terminar: Descargar MP4, Enviar a la granja (`EnviarAGranja`) o **Unir escenas** (envía los clips listos a `/editar/unir` vía `EditarContexto`).

### 3. Créditos y límites
- Link individual: 10 cr. (30 cr. con variación), tope 20/día.
- Perfil TikTok/IG: 30 cr. (50 cr. con variación), tope 5/día.
- Análisis + guion Director IA: 20 cr. (reembolso automático si falla).
- Imágenes y videos por escena: precios estándar del catálogo (`app/lib/catalog.ts`). Admins siempre gratis.

### 4. Base de datos
- `supabase/21_director_ia.sql`: tabla `ai_director_projects` con RLS propio por `user_id`.
