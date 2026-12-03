# TrustFarm Studio (trustfarm.online)

Web de generación de imágenes y videos con IA, en español, cobrada con créditos prepagados (Stripe).
Next.js 16 + Supabase (mismo proyecto que trustmind.online → login compartido) + Gemini API + fal.ai.

## Modelos (`app/lib/catalog.ts`, única fuente de precios)
| Modelo (marca) | Motor | Créditos |
|---|---|---|
| Trust Foto Plus / Ultra | Nano Banana 2 / Pro (Gemini) | 30 / 40 por imagen |
| Trust Foto / Foto Flash | Qwen-Image / Z-Image Turbo | 10 por imagen |
| Trust Foto Pro | Qwen-Image 2.1 Pro (RunPod) | 40 por imagen |
| Trust Cine Lite | Gemini Omni 1.1 Flash | 15/s 720p · 22.5/s 1080p |
| Trust Cine | Gemini Omni 1.1 Flash | 22.5/s 720p · 27.5/s 1080p |
| Trust Clip Pro | Wan 2.2 14B (RunPod) | 12/s 480p · 20/s 720p (5 s) |
| Trust Cine Voz | LTX-2.5 (RunPod) | 20/s 720p · 30/s 1080p |

El total de un video se redondea hacia arriba al crédito entero.

US$1 = 100 créditos (1 crédito = US$0.01) en el paquete Inicial. Paquetes: $10/1000, $25/2750, $50/6000, $100/13000. Plan mensual $20/2600. Oferta de entrada $1/100. (Hasta dic-2026 la unidad era 10 veces más grande; ver `supabase/18_creditos_x10.sql`.)

## Cómo funciona
- `ai_wallets` + `ai_ledger` (supabase/schema.sql): saldo IA **separado** de `smm_balances`; lo pagado con Stripe solo se gasta en generar.
- `POST /api/generate` cobra (`ai_charge`) → lanza en el proveedor. Imágenes Gemini se resuelven en la misma request; Veo/fal quedan `running`.
- El navegador consulta `GET /api/generations/:id` cada 8 s; Vercel Cron `/api/cron/refresh` (1 vez al día, plan Hobby) cubre pestañas cerradas.
- Si falla o pasa 30 min: `failGeneration` reembolsa una sola vez (`ref = refund:<id>`).
- Stripe Checkout (pago único) → webhook `checkout.session.completed` → `ai_credit` idempotente (`ref = stripe:<session>`).
- **Formatos** (`app/lib/templates.ts`, basados en el kit Kitbase): Frutinovelas, Modelos IA y Miniseries TikTok como botones principales + Misterios, Fábulas, Datos curiosos y Finanzas. Cada uno es una receta de pasos que precarga modelo, formato y prompt; lo que va `[entre corchetes]` hay que completarlo antes de generar.
- **Personajes y estilos** (`ai_presets`, supabase/03_personajes.sql): se anteponen al prompt para mantener el mismo personaje en todas las escenas. La foto del personaje va como referencia solo a modelos de imagen; en video la imagen es el primer cuadro.
- **Animar**: cualquier imagen terminada se usa como primer cuadro de un video (`fromGeneration`, el servidor la toma del bucket). Movimientos de cámara predefinidos (`MOTIONS`).
- Admins (`ADMIN_EMAILS`) generan gratis y ven `/admin` (ventas, uso por modelo, regalar créditos).

## Puesta en marcha
1. Correr `supabase/schema.sql`, `02_servidor_local.sql` y `03_personajes.sql` en el SQL Editor de Supabase.
2. Supabase → Auth → URL Configuration: agregar `https://trustfarm.online/auth/callback` a Redirect URLs.
3. Vercel: proyecto nuevo con este repo, dominio trustfarm.online, variables de `.env.example`.
4. Stripe (cuenta LLC): webhook a `https://trustfarm.online/api/stripe/webhook` con eventos
   `checkout.session.completed` y `checkout.session.async_payment_succeeded`.
5. Probar con `sk_test_` + tarjeta 4242 antes de pasar a claves live.

## Desarrollo
`npm install` · `npm run dev` · tipos: `node node_modules/typescript/bin/tsc --noEmit`
