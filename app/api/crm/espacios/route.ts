import { getUser, UNAUTHORIZED } from "@/app/lib/auth";
import { aceptarInvitaciones, db, errorServidor } from "@/app/lib/crm";

export const dynamic = "force-dynamic";

// GET /api/crm/espacios: mi granja + las granjas donde soy editor (activa las invitaciones a mi correo).
export async function GET() {
  const user = await getUser();
  if (!user) return UNAUTHORIZED();
  await aceptarInvitaciones(user).catch(() => {});
  const { data, error } = await db().from("farm_team").select("owner").eq("member_id", user.id).eq("status", "active");
  if (error) return errorServidor("espacios", error);
  const owners = [...new Set((data ?? []).map((r) => r.owner as string))].filter((o) => o !== user.id);
  const otros = await Promise.all(owners.map(async (owner) => {
    const { data: u } = await db().auth.admin.getUserById(owner);
    return { owner, rol: "editor" as const, nombre: u.user?.email ?? "Granja" };
  }));
  return Response.json({
    yo: { id: user.id, email: user.email },
    espacios: [{ owner: user.id, rol: "owner" as const, nombre: "Mi granja" }, ...otros],
  });
}
