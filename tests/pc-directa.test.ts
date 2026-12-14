import test from "node:test";
import assert from "node:assert/strict";
import {
  mezclarPcs,
  normalizarDestinoPc,
  normalizarSubcarpeta,
  parseCodigoConexion,
  validarUrlPc,
} from "../app/lib/pc-directa.ts";

function makeCode(obj: Record<string, unknown>): string {
  const b64 = Buffer.from(JSON.stringify(obj), "utf8").toString("base64url");
  return `tfpc1:${b64}`;
}

test("validarUrlPc permite HTTPS y localhost, rechaza HTTP remoto", () => {
  assert.equal(validarUrlPc("https://pc1.ejemplo.net:8443/"), "https://pc1.ejemplo.net:8443");
  assert.equal(validarUrlPc("http://127.0.0.1:4789/"), "http://127.0.0.1:4789");
  assert.equal(validarUrlPc("http://localhost:4789"), "http://localhost:4789");
  assert.equal(validarUrlPc("http://100.91.175.28:4789"), null);
  assert.equal(validarUrlPc("javascript:alert(1)"), null);
});

test("parseCodigoConexion valida formato, URL y longitud de token", () => {
  const token = "0123456789abcdef0123456789abcdef";
  const parsed = parseCodigoConexion(makeCode({ n: "PC Granja 1", u: "https://pc1.ejemplo.net:8443/", t: token }));
  assert.deepEqual(parsed, { nombre: "PC Granja 1", url: "https://pc1.ejemplo.net:8443", token });

  assert.equal(parseCodigoConexion("invalido"), null);
  assert.equal(parseCodigoConexion(makeCode({ n: "PC", u: "http://10.0.0.1:4789", t: token })), null);
  assert.equal(parseCodigoConexion(makeCode({ n: "PC", u: "https://pc1.ejemplo.net:8443", t: "corto" })), null);
});

test("normalizarSubcarpeta elimina traversal y caracteres inválidos", () => {
  assert.equal(normalizarSubcarpeta("../secreto/@cuenta"), "secreto/@cuenta");
  assert.equal(normalizarSubcarpeta("  @mi.cuenta\\clips/ "), "@mi.cuenta/clips");
  assert.equal(normalizarSubcarpeta("a/b/c/d/e/f"), "a/b/c/d");
  assert.equal(normalizarSubcarpeta("..."), "");
});

test("normalizarDestinoPc y mezclarPcs funcionan limpio", () => {
  assert.deepEqual(normalizarDestinoPc({ pcId: "pc-1", subcarpeta: "@cuenta1" }), { pcId: "pc-1", subcarpeta: "@cuenta1" });
  assert.equal(normalizarDestinoPc({ pcId: "" }), undefined);

  const res = mezclarPcs(
    [{ id: "1", nombre: "PC Remota", url: "https://a.example:8443", token: "1234567890abcdef" }],
    [{ id: "1", nombre: "PC Vieja", url: "https://a.example:8443", token: "1234567890abcdef" }, { id: "2", nombre: "PC Local", url: "http://127.0.0.1:4789", token: "abcdef1234567890" }],
  );
  assert.equal(res.length, 2);
  assert.equal(res.find((p) => p.id === "1")?.nombre, "PC Remota");
});
