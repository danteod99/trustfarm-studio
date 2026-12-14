import { test } from "node:test";
import assert from "node:assert/strict";
import {
  construirSystemPromptDirector,
  construirUserPromptDirector,
  normalizarConfigDirector,
  normalizarResultadoDirector,
  prepararPromptEscena,
} from "../app/lib/director-ia.ts";

test("normalizarConfigDirector: defaults seguros y límites de escenas", () => {
  const c = normalizarConfigDirector({});
  assert.equal(c.aspecto, "9:16");
  assert.equal(c.idioma, "es-pe");
  assert.equal(c.modo, "corto");
  assert.equal(c.num_escenas, 1);
  assert.equal(c.con_dialogo, false);

  const h = normalizarConfigDirector({ modo: "historia", num_escenas: 99, aspecto: "16:9", idioma: "en" });
  assert.equal(h.modo, "historia");
  assert.equal(h.num_escenas, 4);
  assert.equal(h.aspecto, "16:9");
  assert.equal(h.idioma, "en");
  assert.equal(h.con_dialogo, true);
});

test("prompts del Director IA incluyen reglas clave de director-veo3 y realismo", () => {
  const sys = construirSystemPromptDirector();
  assert.match(sys, /No subtitles, no on-screen text/i);
  assert.match(sys, /thats where the camera is/i);
  assert.match(sys, /gimbal|tripod/i);
  assert.match(sys, /sombras de contacto/i);

  const usr = construirUserPromptDirector(
    normalizarConfigDirector({ adaptacion: "Granja de 20 iPhones", modo: "historia", num_escenas: 3, idioma: "es-pe", con_dialogo: true }),
    { tipo: "descarga", red: "instagram", caption: "Mira esto" },
    { character: { name: "Dante", description: "Joven peruano" } }
  );
  assert.match(usr, /Instagram/);
  assert.match(usr, /Granja de 20 iPhones/);
  assert.match(usr, /EXACTAMENTE 3 escenas/);
  assert.match(usr, /Peruvian/);
  assert.match(usr, /Dante/);
});

test("normalizarResultadoDirector: valida estructura, acota escenas y rechaza vacíos", () => {
  assert.equal(normalizarResultadoDirector(null, "corto", 1), null);
  assert.equal(normalizarResultadoDirector({ escenas: [] }, "corto", 1), null);
  assert.equal(
    normalizarResultadoDirector({ escenas: [{ prompt_imagen: "corto", prompt_video: "corto" }] }, "corto", 1),
    null
  );

  const ok = normalizarResultadoDirector(
    {
      titulo: "Caja de 20 iPhones",
      analisis: { resumen: "Gancho rápido", gancho: "Contraste 1 vs 100", estructura: "1 plano", estilo_visual: "UGC", iluminacion: "LED azul", ritmo: "Rápido", audio_original: "Música" },
      biblia: { personaje: "none", escenario: "desk", estilo: "iPhone UGC", objetos_clave: "black phone farm box", realismo: "contact shadows", negativos: "no subtitles" },
      escenas: [
        {
          numero: 1,
          titulo: "Plano inicial",
          resumen_es: "Muestra la caja encendida",
          duracion_seg: 9,
          frase_hook: "Mientras grabas 1 video, esta caja publica 100.",
          prompt_imagen: "Photorealistic vertical photo of a black phone farm box on a worn desk with contact shadows.",
          prompt_video: "Vertical 9:16 realistic UGC video pushing in slowly on a black phone farm box. No subtitles.",
          dialogo: "",
          continuidad: "Inicio",
        },
        {
          numero: 2,
          titulo: "Sobrante en corto",
          resumen_es: "No debería entrar en modo corto",
          duracion_seg: 5,
          frase_hook: "",
          prompt_imagen: "Another scene prompt that is long enough to pass validation.",
          prompt_video: "Another video prompt that is long enough to pass validation.",
          dialogo: "",
          continuidad: "",
        },
      ],
    },
    "corto",
    1
  );
  assert.ok(ok);
  assert.equal(ok.escenas.length, 1);
  assert.equal(ok.escenas[0].duracion_seg, 8);
  assert.equal(ok.escenas[0].image_generation_id, null);
});

test("prepararPromptEscena: agrega negativos si faltan y respeta límite de caracteres", () => {
  const p = prepararPromptEscena("A realistic photo of a desk", "no subtitles, no CGI");
  assert.match(p, /Avoid: no subtitles, no CGI/);

  const already = prepararPromptEscena("Video shot. No subtitles, no captions.", "no subtitles");
  assert.equal(already, "Video shot. No subtitles, no captions.");

  const largo = prepararPromptEscena("x".repeat(2500), "no subtitles", 1980);
  assert.equal(largo.length, 1980);
});
