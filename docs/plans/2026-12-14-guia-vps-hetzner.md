# Guía rápida: levantar tu VPS de video (Hetzner + Docker + HTTPS)

## 1. Crear el VPS en Hetzner Cloud
1. Entra a `https://console.hetzner.cloud` → **Add Server**.
2. **Ubicación:** US East (Ashburn) o Nuremberg (el que mejor latencia te dé; US East suele ir muy rápido con LATAM y Vercel).
3. **Imagen:** `Ubuntu 24.04`.
4. **Tipo:**
   - **CPX31** (4 vCPU AMD, 8 GB RAM, 160 GB SSD — ~US$14/mes) para arrancar.
   - **CPX41** (8 vCPU AMD, 16 GB RAM, 240 GB SSD — ~US$26/mes) si varios editores renderizan a la vez.
5. Agrega tu llave SSH (o usa contraseña por email) y dale **Create & Buy Now**. Copia la **IPv4 pública**.

## 2. Apuntar el subdominio `video.trustfarm.online`
En el panel DNS donde gestionas `trustfarm.online` (Cloudflare / Vercel / registrador):
- Crea un registro **`A`**:
  - **Nombre:** `video`
  - **Valor:** `<IPv4_del_VPS>`
  - **Proxy (si usas Cloudflare):** **DNS Only (nube gris)** para que Caddy genere el certificado SSL automático y no aplique el tope de 100 MB de subida de Cloudflare.

## 3. Instalar y levantar `trustclip` en el VPS
Conéctate por SSH al VPS:
```bash
ssh root@<IPv4_del_VPS>
git clone https://github.com/danteod99/trustclip.git /opt/trustclip
cd /opt/trustclip
bash scripts/setup-vps.sh
```
La primera vez crea `.env` desde `.env.vps.example`. Edítalo con tus claves reales:
```bash
nano .env
```
Completa `SUPABASE_SERVICE_ROLE_KEY`, `GROQ_API_KEY` y `GEMINI_API_KEY` (y ajusta `FAST_CONCURRENCY=2` / `HEAVY_CONCURRENCY=1` para CPX31, o `3` / `2` para CPX41). Luego levanta todo:
```bash
bash scripts/setup-vps.sh
```

Verifica que respondió HTTPS + salud:
```bash
curl -s https://video.trustfarm.online/health
```
Debe responder `{"ok": true, ...}`.

## 4. Conectar `trustfarm-studio` (Vercel)
En **Vercel → `trustfarm-studio` → Settings → Environment Variables** (Production):
- Actualiza (o crea) `TRUSTCLIP_ORIGIN` = `https://video.trustfarm.online`
- Haz **Redeploy** (o fusiona el PR `feat/vps-variaciones`).

## 5. Operación diaria (comandos útiles en el VPS)
```bash
cd /opt/trustclip
docker compose ps                         # ver estado de los 4 contenedores
docker compose logs -f worker-rapido      # ver en vivo las Variaciones únicas
docker compose logs -f worker-pesado      # ver Multiclipping
git pull && docker compose up -d --build  # actualizar cuando haya cambios en trustclip
```
