import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  calcularCobroVariaciones,
  limiteDiarioVariaciones,
  parseOpcionesVariaciones,
  porcentajeVariaciones,
} from "../app/lib/variaciones-nube.ts";

describe("variaciones-nube", () => {
  it("calcula cobro correctamente para admin, Pro y sin Pro", () => {
    assert.equal(calcularCobroVariaciones({ esAdmin: true, esPro: false, subsOn: true }), 0);
    assert.equal(calcularCobroVariaciones({ esAdmin: false, esPro: true, subsOn: false }), 0);
    assert.equal(calcularCobroVariaciones({ esAdmin: false, esPro: true, subsOn: true }), 30);
    assert.equal(calcularCobroVariaciones({ esAdmin: false, esPro: false, subsOn: false }), 10);
    assert.equal(calcularCobroVariaciones({ esAdmin: false, esPro: false, subsOn: true }), 40);
  });

  it("aplica topes diarios diferenciados", () => {
    assert.equal(limiteDiarioVariaciones({ esAdmin: true, esPro: false }), null);
    assert.equal(limiteDiarioVariaciones({ esAdmin: false, esPro: true }), 20);
    assert.equal(limiteDiarioVariaciones({ esAdmin: false, esPro: false }), 5);
  });

  it("valida y sanitiza opciones de entrada", () => {
    const ok = parseOpcionesVariaciones({
      nombre: "mi_video_final.mp4",
      ext: ".MOV",
      numVars: 999,
      subsOn: true,
      pantallaOn: true,
      pantalla: "laptop",
      logoPos: "bl",
      duracion_seg: 42.6,
    });
    assert.equal(ok.ok, true);
    if (ok.ok) {
      assert.equal(ok.data.ext, "mov");
      assert.equal(ok.data.numVars, 50);
      assert.equal(ok.data.pantalla, "laptop");
      assert.equal(ok.data.logoPos, "bl");
      assert.equal(ok.data.duracion_seg, 43);
    }

    const badLogo = parseOpcionesVariaciones({ logo_b64: "javascript:alert(1)" });
    assert.equal(badLogo.ok, false);
  });

  it("calcula porcentaje incremental de avance", () => {
    assert.equal(porcentajeVariaciones({ status: "pendiente" }), 10);
    assert.equal(porcentajeVariaciones({ status: "procesando", options: { numVars: 10 }, result: { items: [1, 2, 3, 4, 5] } }), 55);
    assert.equal(porcentajeVariaciones({ status: "listo" }), 100);
  });
});
