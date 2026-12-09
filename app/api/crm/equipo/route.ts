import { getUser, UNAUTHORIZED } from "@/app/lib/auth";
import { MAX_EDITORES, normalizarEmail } from "@/app/lib/crm-core";
import { db, errorServidor } from "@/app/lib/crm";
import { SIN_PRO, esPro } from "@/app/lib/pro";

export const dynamic = "force-dynamic";

// Equipo de MI granja (solo el dueño): editores invitados por correo.
export async function GET() {
  const user = await getUser();
  if (!user) return UNAUTHORIZED();
  if (!esPro(user)) return SIN_PRO();
  const { data, error } = await db().from("farm_team").select("id, email, status, created_at, accepted_at").eq("owner", user.id).order("created_at");
  if (error) return errorServidor("equipo GET", error);
  return Response.json({ equipo: data ?? [] });
}

// body: { email }
export async function POST(req: Request) {
  const user = await getUser();
  if (!user) return UNAUTHORIZED();
  if (!esPro(user)) return SIN_PRO();
  const body = (await req.json().catch(() => ({}))) as { email?: unknown };
  const email = normalizarEmail(body.email);
  if (!email) return Response.json({ error: "Escribe un correo válido." }, { status: 400 });
  if (email === (user.email || "").toLowerCase()) return Response.json({ error: "Ese es tu propio correo." }, { status: 400 });
  const { count, error: cErr } = await db().from("farm_team").select("id", { count: "exact", head: true }).eq("owner", user.id);
  if (cErr) return errorServidor("equipo count", cErr);
  if ((count ?? 0) >= MAX_EDITORES) return Response.json({ error: `Máximo ${MAX_EDITORES} editores por granja.` }, { status: 400 });
  const { data, error } = await db().from("farm_team")
    .upsert({ owner: user.id, email }, { onConflict: "owner,email", ignoreDuplicates: true })
    .select("id, email, status, created_at, accepted_at");
  if (error) return errorServidor("equipo POST", error);
  return Response.json({ ok: true, nuevo: (data ?? []).length > 0 });
}
