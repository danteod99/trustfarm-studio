import { getUser, UNAUTHORIZED } from "@/app/lib/auth";
import { puede } from "@/app/lib/crm-core";
import { NO_ESPACIO, db, errorServidor, espacioDe, espacioPedido } from "@/app/lib/crm";
import { SIN_PRO } from "@/app/lib/pro";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

// PATCH: cambia la persona de una cuenta. body: { espacio?, persona_id: uuid | null }
export async function PATCH(req: Request, { params }: Ctx) {
  const user = await getUser();
  if (!user) return UNAUTHORIZED();
  const { id } = await params;
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const esp = await espacioDe(user, espacioPedido(req, body));
  if (!esp || !puede(esp.rol, "personas")) return NO_ESPACIO();
  if (!esp.pro) return SIN_PRO(esp.rol === "editor");
  const personaId = typeof body.persona_id === "string" && body.persona_id ? body.persona_id : null;
  if (personaId) {
    const { data: p } = await db().from("farm_personas").select("id").eq("id", personaId).eq("owner", esp.owner).maybeSingle();
    if (!p) return Response.json({ error: "Persona no válida." }, { status: 400 });
  }
  const { data, error } = await db().from("farm_accounts").update({ persona_id: personaId }).eq("id", id).eq("user_id", esp.owner).select("id, handle, network, persona_id, notes").maybeSingle();
  if (error) return errorServidor("cuentas PATCH", error);
  if (!data) return Response.json({ error: "No existe." }, { status: 404 });
  return Response.json({ cuenta: data });
}

// DELETE: borra la cuenta de la granja (también de Modo Granja).
export async function DELETE(req: Request, { params }: Ctx) {
  const user = await getUser();
  if (!user) return UNAUTHORIZED();
  const { id } = await params;
  const esp = await espacioDe(user, espacioPedido(req));
  if (!esp || !puede(esp.rol, "personas")) return NO_ESPACIO();
  if (!esp.pro) return SIN_PRO(esp.rol === "editor");
  const { error } = await db().from("farm_accounts").delete().eq("id", id).eq("user_id", esp.owner);
  if (error) return errorServidor("cuentas DELETE", error);
  return Response.json({ ok: true });
}
