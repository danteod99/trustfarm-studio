import { getUser, UNAUTHORIZED } from "@/app/lib/auth";
import { db, errorServidor } from "@/app/lib/crm";

export const dynamic = "force-dynamic";

const sinTabla = (e: { code?: string; message?: string } | null) =>
  !!e && (e.code === "42P01" || e.code === "PGRST205" || /farm_pcs/.test(e.message ?? "") && /does not exist|schema cache/i.test(e.message ?? ""));

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getUser();
  if (!user) return UNAUTHORIZED();
  const { id } = await params;
  if (!id) return Response.json({ error: "Falta el id de la PC." }, { status: 400 });
  const { error } = await db().from("farm_pcs").delete().eq("id", id).eq("owner_id", user.id);
  if (sinTabla(error)) return Response.json({ ok: true, faltaSql: true });
  if (error) return errorServidor("pcs DELETE", error);
  return Response.json({ ok: true });
}
