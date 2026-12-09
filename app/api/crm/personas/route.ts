import { getUser, UNAUTHORIZED } from "@/app/lib/auth";
import { MAX_FARM_ACCOUNTS } from "@/app/lib/granja";
import { MAX_PERSONAS, limpiarNombre, limpiarTexto, puede } from "@/app/lib/crm-core";
import { NO_ESPACIO, db, errorServidor, espacioDe, espacioPedido } from "@/app/lib/crm";
import { SIN_PRO } from "@/app/lib/pro";

export const dynamic = "force-dynamic";

// GET /api/crm/personas?espacio=: personas de la granja + todas sus cuentas (con persona_id).
export async function GET(req: Request) {
  const user = await getUser();
  if (!user) return UNAUTHORIZED();
  const esp = await espacioDe(user, espacioPedido(req));
  if (!esp) return NO_ESPACIO();
  if (!esp.pro) return SIN_PRO(esp.rol === "editor");
  const [p, c] = await Promise.all([
    db().from("farm_personas").select("id, name, notes, loop_id, created_at").eq("owner", esp.owner).order("created_at").limit(MAX_PERSONAS),
    db().from("farm_accounts").select("id, handle, network, persona_id, notes").eq("user_id", esp.owner).order("created_at").limit(MAX_FARM_ACCOUNTS),
  ]);
  if (p.error) return errorServidor("personas GET", p.error);
  if (c.error) return errorServidor("cuentas GET", c.error);
  return Response.json({ rol: esp.rol, personas: p.data ?? [], cuentas: c.data ?? [] });
}

// body: { espacio?, name, notes? }
export async function POST(req: Request) {
  const user = await getUser();
  if (!user) return UNAUTHORIZED();
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const esp = await espacioDe(user, espacioPedido(req, body));
  if (!esp || !puede(esp.rol, "personas")) return NO_ESPACIO();
  if (!esp.pro) return SIN_PRO(esp.rol === "editor");
  const name = limpiarNombre(body.name);
  if (!name) return Response.json({ error: "Ponle un nombre a la persona (máximo 60 letras)." }, { status: 400 });
  const { count } = await db().from("farm_personas").select("id", { count: "exact", head: true }).eq("owner", esp.owner);
  if ((count ?? 0) >= MAX_PERSONAS) return Response.json({ error: `Máximo ${MAX_PERSONAS} personas.` }, { status: 400 });
  const { data, error } = await db().from("farm_personas")
    .insert({ owner: esp.owner, name, notes: limpiarTexto(body.notes, 500) })
    .select("id, name, notes, loop_id, created_at").single();
  if (error?.code === "23505") return Response.json({ error: "Ya hay una persona con ese nombre." }, { status: 409 });
  if (error) return errorServidor("personas POST", error);
  return Response.json({ persona: data });
}
