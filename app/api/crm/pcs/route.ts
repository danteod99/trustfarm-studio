import { getUser, UNAUTHORIZED } from "@/app/lib/auth";
import { db, errorServidor } from "@/app/lib/crm";
import { validarUrlPc } from "@/app/lib/pc-directa";

export const dynamic = "force-dynamic";

const MAX_PCS = 40;

const sinTabla = (e: { code?: string; message?: string } | null) =>
  !!e && (e.code === "42P01" || e.code === "PGRST205" || /farm_pcs/.test(e.message ?? "") && /does not exist|schema cache/i.test(e.message ?? ""));

// GET → { pcs, faltaSql? } de las PCs conectadas del usuario actual.
export async function GET() {
  const user = await getUser();
  if (!user) return UNAUTHORIZED();
  const { data, error } = await db()
    .from("farm_pcs")
    .select("id, nombre, url, token, carpeta_base, created_at")
    .eq("owner_id", user.id)
    .order("created_at", { ascending: false })
    .limit(MAX_PCS);
  if (sinTabla(error)) return Response.json({ pcs: [], faltaSql: true });
  if (error) return errorServidor("pcs GET", error);
  return Response.json({ pcs: data ?? [] });
}

// POST { nombre, url, token, carpeta_base? } → guarda o actualiza por URL.
export async function POST(req: Request) {
  const user = await getUser();
  if (!user) return UNAUTHORIZED();
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const nombre = (typeof body.nombre === "string" ? body.nombre.trim() : "").slice(0, 80);
  const url = validarUrlPc(typeof body.url === "string" ? body.url : "");
  const token = typeof body.token === "string" ? body.token.trim().slice(0, 128) : "";
  const carpetaBase = (typeof body.carpeta_base === "string" ? body.carpeta_base.trim() : "").slice(0, 240);
  if (!nombre) return Response.json({ error: "Ponle un nombre a la PC." }, { status: 400 });
  if (!url) return Response.json({ error: "Dirección de conexión inválida." }, { status: 400 });
  if (token.length < 16) return Response.json({ error: "Clave de conexión inválida." }, { status: 400 });

  const { data: existente, error: eSel } = await db()
    .from("farm_pcs")
    .select("id")
    .eq("owner_id", user.id)
    .eq("url", url)
    .maybeSingle();
  if (sinTabla(eSel)) {
    return Response.json({
      pc: { id: crypto.randomUUID(), nombre, url, token, carpeta_base: carpetaBase },
      faltaSql: true,
    });
  }
  if (eSel) return errorServidor("pcs POST lookup", eSel);

  if (existente) {
    const { data, error } = await db()
      .from("farm_pcs")
      .update({ nombre, token, carpeta_base: carpetaBase })
      .eq("id", existente.id)
      .eq("owner_id", user.id)
      .select("id, nombre, url, token, carpeta_base")
      .single();
    if (error) return errorServidor("pcs POST update", error);
    return Response.json({ pc: data });
  }

  const { data, error } = await db()
    .from("farm_pcs")
    .insert({ owner_id: user.id, nombre, url, token, carpeta_base: carpetaBase })
    .select("id, nombre, url, token, carpeta_base")
    .single();
  if (sinTabla(error)) {
    return Response.json({
      pc: { id: crypto.randomUUID(), nombre, url, token, carpeta_base: carpetaBase },
      faltaSql: true,
    });
  }
  if (error) return errorServidor("pcs POST insert", error);
  return Response.json({ pc: data });
}
