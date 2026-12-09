import { getUser, UNAUTHORIZED } from "@/app/lib/auth";
import { limpiarNombre, limpiarTexto, nombreBucle, puede } from "@/app/lib/crm-core";
import { NO_ESPACIO, db, errorServidor, espacioDe, espacioPedido } from "@/app/lib/crm";
import { SIN_PRO } from "@/app/lib/pro";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

// body: { espacio?, name?, notes? }
export async function PATCH(req: Request, { params }: Ctx) {
  const user = await getUser();
  if (!user) return UNAUTHORIZED();
  const { id } = await params;
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const esp = await espacioDe(user, espacioPedido(req, body));
  if (!esp || !puede(esp.rol, "personas")) return NO_ESPACIO();
  if (!esp.pro) return SIN_PRO(esp.rol === "editor");
  const patch: Record<string, string> = {};
  if (body.name !== undefined) {
    const name = limpiarNombre(body.name);
    if (!name) return Response.json({ error: "Nombre no válido." }, { status: 400 });
    patch.name = name;
  }
  if (body.notes !== undefined) patch.notes = limpiarTexto(body.notes, 500);
  if (!Object.keys(patch).length) return Response.json({ error: "Nada que cambiar." }, { status: 400 });
  const { data, error } = await db().from("farm_personas").update(patch).eq("id", id).eq("owner", esp.owner).select("id, name, notes, loop_id").maybeSingle();
  if (error?.code === "23505") return Response.json({ error: "Ya hay una persona con ese nombre." }, { status: 409 });
  if (error) return errorServidor("personas PATCH", error);
  if (!data) return Response.json({ error: "No existe." }, { status: 404 });
  // El operador ve el nombre en TrustFarm Desktop: se mantiene al día.
  if (patch.name && data.loop_id) await db().from("tool_loops").update({ name: nombreBucle(patch.name) }).eq("id", data.loop_id).eq("owner", esp.owner);
  return Response.json({ persona: data });
}

// DELETE: borra la persona (sus cuentas quedan sin persona). No se puede si hay envíos sin recoger por la granja.
export async function DELETE(req: Request, { params }: Ctx) {
  const user = await getUser();
  if (!user) return UNAUTHORIZED();
  const { id } = await params;
  const esp = await espacioDe(user, espacioPedido(req));
  if (!esp || !puede(esp.rol, "personas")) return NO_ESPACIO();
  if (!esp.pro) return SIN_PRO(esp.rol === "editor");
  const { data: p, error } = await db().from("farm_personas").select("id, loop_id").eq("id", id).eq("owner", esp.owner).maybeSingle();
  if (error) return errorServidor("personas DELETE", error);
  if (!p) return Response.json({ error: "No existe." }, { status: 404 });
  if (p.loop_id) {
    const { count } = await db().from("tool_deliveries").select("id", { count: "exact", head: true })
      .eq("loop_id", p.loop_id).in("status", ["pending_pickup", "picked"]);
    if ((count ?? 0) > 0) return Response.json({ error: "Esta persona tiene videos que la granja aún no recoge. Espera a que los recoja o desapruébalos." }, { status: 409 });
  }
  const { error: dErr } = await db().from("farm_personas").delete().eq("id", id).eq("owner", esp.owner);
  if (dErr) return errorServidor("personas DELETE", dErr);
  if (p.loop_id) await db().from("tool_loops").delete().eq("id", p.loop_id).eq("owner", esp.owner).eq("tool", "editor");
  return Response.json({ ok: true });
}
