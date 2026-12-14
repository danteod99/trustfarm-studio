# Diseño: Conexión directa a PCs de granja desde TrustFarm Studio

Fecha: 2026-12-14  
Repositorios: `trustfarm-desktop` (`feat/conexion-directa-studio`) y `trustfarm-studio` (`feat/conexion-directa-pcs`)

## Regla de producto (marca)
- En **toda la interfaz visible** (Studio y Desktop) **nunca** se menciona el nombre de la red privada subyacente (Tailscale).
- Toda la UI usa terminología propia: **«Conexión directa a PCs»**, **«PCs conectadas»**, **«Conexión directa con Studio»**, **«red privada»**.

## Objetivo
Permitir que cualquier cliente de TrustFarm Studio (y las granjas propias de Dante) conecte sus PCs de granja que corren **TrustFarm Desktop** para enviar videos aprobados (`✓`) desde `/editar` (Cortos, Variaciones, Crear por cuenta y Multiclipping) **directamente a la carpeta de cada cuenta en esa PC**, sin pasar los archivos de video por Vercel ni por Supabase Storage.

## 1. TrustFarm Desktop (receptor nativo en Rust + panel en Ajustes)

### 1.1 Módulo Rust (`src-tauri/src/studio_direct/`)
- Servidor HTTP local en `127.0.0.1:4789` (configurable, por defecto `4789`), implementado con `tokio::net::TcpListener` puro (sin agregar dependencias externas nuevas al `Cargo.lock`).
- Persistencia en `<app_data>/studio-direct.json`:
  - `enabled: bool`
  - `port: u16` (default `4789`)
  - `root_dir: String` (carpeta raíz elegida por el usuario)
  - `token: String` (secreto hexadecimal de 32 bytes generado una vez)
  - `recent: Vec<ReceivedEntry>` (últimos 20 videos recibidos)
- Integración silenciosa con el demonio de red privada local (detección automática del CLI en Windows y macOS):
  - Lee estado y DNS HTTPS propio de la máquina (`status --json`).
  - Al activar el receptor, configura el túnel HTTPS (`serve --bg --https=443 http://127.0.0.1:<port>`).
  - Si la red privada no está disponible o falta habilitar HTTPS, el servidor local sigue funcionando en `http://127.0.0.1:<port>` (útil si el usuario edita en la misma PC) y reporta un estado neutro a la UI.
- **Seguridad HTTP:**
  - CORS estricto: solo orígenes `https://trustfarm.online`, `https://www.trustfarm.online` y `http://localhost:3000`.
  - Cabecera `Access-Control-Allow-Private-Network: true` en respuestas y preflight `OPTIONS` (requerido por Chrome/Edge para peticiones HTTPS → red privada).
  - Autenticación `Authorization: Bearer <token>` en comparación de tiempo constante.
  - Sanitización estricta de subcarpeta y nombre de archivo (prohibido `..`, rutas absolutas, caracteres inválidos Windows `<>:"/\|?*`; verificación de que la ruta resuelta permanece dentro de `root_dir`).
  - Escritura atómica (`.part` → `rename`) con límite razonable de streaming a disco sin cargar el video entero en RAM.
- **Endpoints:**
  - `GET /api/ping` → `{ ok, nombre, carpeta, libreBytes, version }`
  - `GET /api/carpetas` → `{ ok, carpetas: string[] }` (subcarpetas inmediatas en `root_dir`)
  - `POST /api/video` → headers `X-Video-Name`, `X-Video-Folder`, `X-Video-Title` (UTF-8 URI-encoded), `X-Video-Caption` (UTF-8 URI-encoded) y body binario crudo del video (streaming directo a disco, evitando overhead de base64/multipart en Rust puro y permitiendo `XMLHttpRequest.upload.onprogress` real en el navegador). Guarda `<nombre>.mp4` (evitando colisión con sufijo numérico si ya existe) y `<nombre>.txt` con `caption || titulo`.
- **Código de conexión (1 clic):**
  - Cadena `tfpc1:<base64url(JSON)>` con `{ n: nombrePc, u: urlHttpsOLocal, t: token }`.

### 1.2 Interfaz en TrustFarm Desktop (Vue + i18n)
- Nueva tarjeta en Ajustes (`Settings`) **«Conexión directa con Studio»**:
  - Interruptor activar/desactivar.
  - Selector de carpeta raíz donde se guardan los videos.
  - Indicador de estado neutro (`Red directa activa`, `Solo en esta PC`, `Apagado`) y dirección lista.
  - Botón **«Copiar código de conexión»** y botón **«Regenerar clave»**.
  - Lista compacta de últimos videos recibidos (carpeta, archivo, hora).
- Todas las claves agregadas a los archivos i18n sin mencionar "Tailscale".

## 2. TrustFarm Studio (`trustfarm.online`, `/editar`)

### 2.1 Modelo de datos y almacenamiento
- **Tabla opcional `farm_pcs`** (`supabase/21_pcs_directas.sql`):
  - `id uuid primary key`, `owner_id uuid not null`, `nombre text`, `url text`, `token text`, `carpeta_base text`, `created_at timestamptz`.
  - API `/api/crm/pcs` (`GET`, `POST`, `DELETE`) con patrón `faltaSql` + sincronización/fallback transparente a `localStorage` (`studio.pcs.v1`) para que funcione de inmediato incluso antes de correr SQL o sin Pro.
- **Destino por cuenta (`Plantilla.destinoPc`):**
  - Extiende `Plantilla` (`app/lib/plantillas.ts`) con `destinoPc?: { pcId: string; subcarpeta?: string }`.
  - Así se guarda dentro del `jsonb` existente `farm_accounts.plantilla` sin migración obligatoria en `farm_accounts`.
  - En **Personas y cuentas** (`Personas.tsx`) y en la vista de **PCs conectadas**, cada cuenta puede vincularse a una PC conectada y su subcarpeta (por defecto `@handle`, con sugerencias obtenidas en vivo de `GET /api/carpetas`).

### 2.2 Módulo cliente (`app/lib/pc-directa.ts`)
- Parseo y validación de código de conexión `tfpc1:...` (y formato manual URL + token).
- `probarPc(pc)` → `GET <url>/api/ping` con timeout corto.
- `listarCarpetasPc(pc)` → `GET <url>/api/carpetas`.
- `enviarVideoAPc(pc, { blob, nombre, subcarpeta, titulo, caption, onProgress })` → `XMLHttpRequest` `POST <url>/api/video` con progreso real `0..100` y mensajes de error claros sin mencionar "Tailscale".

### 2.3 Flujo en `/editar`
- Nueva sección **«PCs conectadas»** en `MenuEditar.tsx` (ruta `/editar/pcs`):
  - Pegar código de conexión de TrustFarm Desktop → prueba conexión en vivo y guarda la PC.
  - Ver estado en vivo (`Conectada ✓` / `Sin conexión`), espacio libre y probar conexión.
  - Asignar rápidamente qué PC y subcarpeta usa cada cuenta.
- **Envío al aprobar (`✓`)** en `EnviarAGranja.tsx` (usado por **Cortos**, **Variaciones** y **Multiclipping**) y en `PorCuenta.tsx`:
  - Cuando una cuenta tiene PC conectada asignada (o el usuario elige modo **«Directo a PC»** en `EnviarAGranja`), envía los archivos directo desde el navegador a esa PC con progreso real y confirmación `✓ Guardado en <PC>/<carpeta>`.
  - Si la PC no responde, muestra aviso claro + botón **Reintentar** y opción de enviar por la nube o descargar.
  - Si no hay PC asignada, mantiene intacto el envío actual por la nube.
