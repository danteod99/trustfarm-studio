import { test } from "node:test";
import assert from "node:assert/strict";
import { opcionesDescargar, parsearUrlSocial } from "../app/lib/descarga-social.ts";
import { detectarRedPerfil, limpiarUsuario, opcionesPerfil } from "../app/lib/perfil.ts";

test("parsearUrlSocial: acepta links oficiales de TikTok y limpia tracking", () => {
  assert.deepEqual(parsearUrlSocial("https://www.tiktok.com/@dante.contemp/video/7412345678901234567?is_from_webapp=1&sender_device=pc"), {
    red: "tiktok",
    url: "https://www.tiktok.com/@dante.contemp/video/7412345678901234567",
    etiqueta: "TikTok · @dante.contemp",
  });
  assert.deepEqual(parsearUrlSocial("https://vm.tiktok.com/ZMh123abc/"), {
    red: "tiktok",
    url: "https://vm.tiktok.com/ZMh123abc/",
    etiqueta: "TikTok · video",
  });
  assert.deepEqual(parsearUrlSocial("https://vt.tiktok.com/ZSY987xyz"), {
    red: "tiktok",
    url: "https://vt.tiktok.com/ZSY987xyz/",
    etiqueta: "TikTok · video",
  });
  assert.deepEqual(parsearUrlSocial("https://www.tiktok.com/t/ZP8AbCdEf/"), {
    red: "tiktok",
    url: "https://www.tiktok.com/t/ZP8AbCdEf/",
    etiqueta: "TikTok · video",
  });
});

test("parsearUrlSocial: acepta Reels, posts y TV de Instagram", () => {
  assert.deepEqual(parsearUrlSocial("https://www.instagram.com/reel/DCx123AbC-_/ ?igsh=abc".replace(" ", "")), {
    red: "instagram",
    url: "https://www.instagram.com/reel/DCx123AbC-_/",
    etiqueta: "Instagram · Reel",
  });
  assert.deepEqual(parsearUrlSocial("https://instagram.com/princeofbots/reels/AbCdEf12345/"), {
    red: "instagram",
    url: "https://www.instagram.com/reel/AbCdEf12345/",
    etiqueta: "Instagram · @princeofbots",
  });
  assert.deepEqual(parsearUrlSocial("https://m.instagram.com/p/CxYz1234567/?utm_source=ig_web"), {
    red: "instagram",
    url: "https://www.instagram.com/p/CxYz1234567/",
    etiqueta: "Instagram · post",
  });
});

test("parsearUrlSocial: rechaza hosts no permitidos, perfiles sin video o protocolos raros", () => {
  for (const mal of [
    "",
    null,
    "https://youtube.com/watch?v=dQw4w9WgXcQ",
    "https://evil-tiktok.com/@a/video/1234567890",
    "https://localhost/reel/AbCdEf123/",
    "file:///etc/passwd",
    "https://www.tiktok.com/@dante.contemp",
    "https://www.instagram.com/princeofbots/",
    "https://www.instagram.com/explore/",
  ]) {
    assert.equal(parsearUrlSocial(mal), null, String(mal));
  }
});

test("opcionesDescargar: normaliza variación y versiones", () => {
  assert.equal(opcionesDescargar({ url: "https://example.com/foo" }), null);
  const limpio = opcionesDescargar({ url: "https://www.instagram.com/reel/AbCdEf12345/" });
  assert.deepEqual(limpio?.opciones, {
    tipo: "descargar",
    red: "instagram",
    url: "https://www.instagram.com/reel/AbCdEf12345/",
    variacion: null,
  });
  const conMarco = opcionesDescargar({
    url: "https://vm.tiktok.com/ZMh123abc/",
    variacion: "marco",
    estilo: "blur",
    versiones: 3,
  });
  assert.deepEqual(conMarco?.opciones, {
    tipo: "descargar",
    red: "tiktok",
    url: "https://vm.tiktok.com/ZMh123abc/",
    variacion: "marco",
    estilo: "blur",
    versiones: 3,
  });
});

test("perfil: soporta perfiles de Instagram y auto-detecta la red desde la URL", () => {
  assert.equal(limpiarUsuario("https://www.instagram.com/princeofbots/?hl=es"), "princeofbots");
  assert.equal(limpiarUsuario("https://www.instagram.com/reel/AbCdEf12345/"), null);
  assert.equal(detectarRedPerfil("https://www.instagram.com/princeofbots/"), "instagram");
  assert.equal(detectarRedPerfil("https://www.tiktok.com/@trustmind.app"), "tiktok");
  assert.equal(detectarRedPerfil("@solo_handle"), null);

  const ig = opcionesPerfil({ usuario: "https://www.instagram.com/princeofbots/", orden: "virales", max_videos: 5 });
  assert.deepEqual(ig, { tipo: "perfil", red: "instagram", handle: "princeofbots", max_videos: 5, variacion: null });

  const igExplicit = opcionesPerfil({ red: "instagram", usuario: "@mi_tienda", max_videos: 4 });
  assert.equal(igExplicit?.red, "instagram");
  assert.equal(igExplicit?.handle, "mi_tienda");
});
