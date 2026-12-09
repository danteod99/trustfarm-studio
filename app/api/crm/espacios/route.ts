import { getUser, UNAUTHORIZED } from "@/app/lib/auth";
import { aceptarInvitaciones, db, errorServidor } from "@/app/lib/crm";
import { PRO_WHATSAPP_URL, esPro } from "@/app/lib/pro";

export const dynamic = "force-dynamic";

// GET /api/crm/espacios: mi granja (si soy Pro) + las granjas Pro donde soy editor (activa las invitaciones a mi correo).
export async function GET() {
  const user = await getUser();
  if (!user) return UNAUTHORIZED();
  await aceptarInvitaciones(user).catch(() => {});
  const { data, error } = await db().from("farm_team").select("owner").eq("member_id", user.id).eq("status", "active");
  if (error) return errorServidor("espacios", error);
  const owners = [...new Set((data ?? []).map((r) => r.owner as string))].filter((o) => o !== user.id);
  const otros = (await Promise.all(owners.map(async (owner) => {
    const { data: u } = await db().auth.admin.getUserById(owner);
    // Los editores entran gracias al Pro del dueño: si el dueño ya no es Pro, esa granja no aparece.
    return u.user && esPro(u.user) ? { owner, rol: "editor" as const, nombre: u.user.email ?? "Granja" } : null;
  }))).filter((x) => x !== null);
  const pro = esPro(user);
  return Response.json({
    yo: { id: user.id, email: user.email, pro },
    whatsapp: PRO_WHATSAPP_URL,
    espacios: [...(pro ? [{ owner: user.id, rol: "owner" as const, nombre: "Mi granja" }] : []), ...otros],
  });
}
