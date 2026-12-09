import { getUser, UNAUTHORIZED } from "@/app/lib/auth";
import { db, errorServidor } from "@/app/lib/crm";
import { SIN_PRO, esPro } from "@/app/lib/pro";

export const dynamic = "force-dynamic";

// DELETE: el dueño quita a un editor (pierde el acceso al instante).
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getUser();
  if (!user) return UNAUTHORIZED();
  if (!esPro(user)) return SIN_PRO();
  const { id } = await params;
  const { error } = await db().from("farm_team").delete().eq("id", id).eq("owner", user.id);
  if (error) return errorServidor("equipo DELETE", error);
  return Response.json({ ok: true });
}
