import { test } from "node:test";
import assert from "node:assert/strict";
import {
  LOOKS, assColor, assDePlantilla, captionFinal, clipDeCuenta, normalizarPlantilla, plantillaPorDefecto,
} from "../app/lib/plantillas.ts";

test("la plantilla por defecto es fija por cuenta y dentro de rangos", () => {
  const a = plantillaPorDefecto("cuenta-1");
  assert.deepEqual(a, plantillaPorDefecto("cuenta-1"));
  assert.ok(LOOKS.some((l) => l.id === a.look));
  assert.ok(a.zoom >= 1 && a.zoom <= 1.06);
  assert.ok(a.velocidad >= 0.97 && a.velocidad <= 1.03);
  const distintas = new Set(Array.from({ length: 30 }, (_, i) => JSON.stringify(plantillaPorDefecto(`c${i}`)))).size;
  assert.ok(distintas > 10, "cuentas distintas → plantillas distintas");
});

test("normalizar limpia lo que manda el navegador", () => {
  const p = normalizarPlantilla({
    look: "inventado", zoom: 9, velocidad: "x",
    gancho: { activo: true, tono: "raro", idioma: "fr", color: "cian", segundos: 99 },
    subtitulos: { activo: true, color: "rosa", tamano: "xl", posicion: "centro" },
    marca: { activo: true, texto: "<b>@mi.marca</b>" + "x".repeat(80) },
    caption: { base: "hola", hashtags: "#a #b" },
  }, "c1");
  const d = plantillaPorDefecto("c1");
  assert.equal(p.look, d.look);
  assert.equal(p.zoom, 1.06);
  assert.equal(p.velocidad, d.velocidad);
  assert.equal(p.gancho.activo, true);
  assert.equal(p.gancho.tono, d.gancho.tono);
  assert.equal(p.gancho.idioma, "es");
  assert.equal(p.gancho.color, "cian");
  assert.equal(p.gancho.segundos, 30);
  assert.equal(p.subtitulos.tamano, "m");
  assert.equal(p.subtitulos.posicion, "centro");
  assert.ok(!p.marca.texto.includes("<") && p.marca.texto.length <= 40);
  assert.deepEqual(normalizarPlantilla(null, "c1"), d);
});

test("color ASS en orden BGR", () => {
  assert.equal(assColor("#22D3EE"), "&H00EED322");
  assert.equal(assColor("#FFFFFF"), "&H00FFFFFF");
});

test("ASS: vacío si no hay nada que quemar; con gancho, subtítulos y marca", () => {
  const p = plantillaPorDefecto("c1");
  assert.equal(assDePlantilla(1080, 1920, p, { handle: "x", gancho: "Hola" }), "");
  const q = normalizarPlantilla({
    gancho: { activo: true, color: "amarillo", segundos: 3 },
    subtitulos: { activo: true, color: "cian" },
    marca: { activo: true },
  }, "c1");
  const ass = assDePlantilla(1080, 1920, q, {
    handle: "mi.cuenta", gancho: "Mira esto",
    words: [{ word: "hola", start: 0, end: 0.5 }, { word: "mundo", start: 0.5, end: 1 }],
  });
  assert.match(ass, /Style: Hook,Anton,\d+,&H004DE1FF/);
  assert.match(ass, /Style: Caption,Anton,\d+,&H00EED322/);
  assert.match(ass, /Hook,,0,0,0,,Mira esto/);
  assert.match(ass, /0:00:03\.00,Hook/);
  assert.match(ass, /Marca,,0,0,0,,@mi\.cuenta/);
  assert.match(ass, /Caption,,0,0,0,,/);
});

test("caption: IA o base + hashtags que falten", () => {
  const p = normalizarPlantilla({ caption: { base: "Base", hashtags: "#fit #gym" } }, "c1");
  assert.equal(captionFinal(p), "Base\n\n#fit #gym");
  assert.equal(captionFinal(p, "De la IA #fit"), "De la IA #fit\n\n#gym");
  assert.equal(captionFinal(normalizarPlantilla({}, "c1"), "Solo IA"), "Solo IA");
});

test("reparto de clips entre cuentas", () => {
  assert.deepEqual([0, 1, 2, 3, 4].map((i) => clipDeCuenta(i, 2)), [0, 1, 0, 1, 0]);
  assert.equal(clipDeCuenta(3, 0), 0);
});

test("subtítulos siguen la velocidad de la cuenta", () => {
  const q = normalizarPlantilla({ velocidad: 1.02, subtitulos: { activo: true } }, "c1");
  const ass = assDePlantilla(1080, 1920, q, { handle: "x", segments: [{ start: 10.2, end: 12.24, text: "hola" }] });
  assert.match(ass, /Dialogue: 0,0:00:10\.00,0:00:12\.00,Caption/);
});

test("preconfiguraciones por herramienta: solo conocidas, objetos y con tope", () => {
  const p = normalizarPlantilla({ herramientas: { clips: { numClips: 5 }, raro: { x: 1 }, cortos: [1], perfil: "x", envivo: { big: "x".repeat(800_000) } } }, "c1");
  assert.deepEqual(p.herramientas, { clips: { numClips: 5 } });
});
