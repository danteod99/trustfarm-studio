import { getUser, UNAUTHORIZED } from "@/app/lib/auth";
import { topeAbort } from "@/app/lib/claude-tope";
import { cobrar } from "@/app/lib/editar-cobro";
import { EDITAR_PRECIOS } from "@/app/lib/editar";
import { geminiFastModel, geminiJson } from "@/app/lib/gemini-llm";

// ¿El video ya trae subtítulos quemados? Recibe 1–4 fotogramas (JPEG base64, mitad inferior)
// y responde con Gemini para no subtitular dos veces. Si la IA no está configurada, se omite sin cobro.
export const maxDuration = 60;

const SUBS_SCHEMA = {
  type: "object",
  properties: {
    hasSubtitles: { type: "boolean" },
  },
  required: ["hasSubtitles"],
};

export async function POST(req: Request) {
  const user = await getUser();
  if (!user) return UNAUTHORIZED();
  const key = process.env.GEMINI_API_KEY;
  if (!key) return Response.json({ hasSubtitles: false, skipped: true, cost: 0 });

  const { frames } = (await req.json().catch(() => ({}))) as { frames?: unknown[] };
  const imgs = (Array.isArray(frames) ? frames : [])
    .slice(0, 4)
    .filter((f): f is string => typeof f === "string" && f.length > 100 && f.length < 1_400_000);
  if (!imgs.length) return Response.json({ error: "Faltan los fotogramas." }, { status: 400 });

  const cobro = await cobrar(user, EDITAR_PRECIOS.detectarSubs, "editar:detectar-subtitulos");
  if (cobro instanceof Response) return cobro;

  try {
    const data = (await geminiJson({
      apiKey: key,
      model: geminiFastModel(),
      frames: imgs,
      schema: SUBS_SCHEMA,
      maxTokens: 120,
      temperature: 0,
      thinkingBudget: 0,
      signal: topeAbort(maxDuration, 10_000),
      timeoutMs: 25_000,
      prompt:
        "Estas imágenes son la mitad inferior de fotogramas de un mismo video. ¿En alguna se ven subtítulos o captions sobreimpresos (texto que transcribe lo que se habla, quemado en la imagen)? Ignora logos, marcas de agua, banners de noticias y texto del entorno (carteles, ropa, pantallas). Responde SOLO con JSON: {\"hasSubtitles\": true} o {\"hasSubtitles\": false}",
    })) as { hasSubtitles?: unknown };
    return Response.json({ hasSubtitles: Boolean(data?.hasSubtitles), cost: cobro.amount });
  } catch (e) {
    console.error("[editar/detectar-subtitulos]", e);
    await cobro.refund("detección de subtítulos falló");
    return Response.json({ hasSubtitles: false, skipped: true, cost: 0 });
  }
}
