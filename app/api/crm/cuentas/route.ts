import { getUser, UNAUTHORIZED } from "@/app/lib/auth";
import { MAX_FARM_ACCOUNTS, parseAccountsText, parseNetwork } from "@/app/lib/granja";
import { puede } from "@/app/lib/crm-core";
import { NO_ESPACIO, db, errorServidor, espacioDe, espacioPedido } from "@/app/lib/crm";
import { SIN_PRO } from "@/app/lib/pro";

export const dynamic = "force-dynamic";

// POST: agrega cuentas a una persona (las que ya estaban guardadas se le asignan).
// body: { espacio?, persona_id, text: "una por línea", network: red para los @usuario sueltos }
export async function POST(req: Request) {
  const user = await getUser();
  if (!user) return UNAUTHORIZED();
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const esp = await espacioDe(user, espacioPedido(req, body));
  if (!esp || !puede(esp.rol, "personas")) return NO_ESPACIO();
  if (!esp.pro) return SIN_PRO(esp.rol === "editor");
  const personaId = typeof body.persona_id === "string" ? body.persona_id : "";
  const { data: persona } = await db().from("farm_personas").select("id").eq("id", personaId).eq("owner", esp.owner).maybeSingle();
  if (!persona) return Response.json({ error: "Elige una persona." }, { status: 400 });
  const def = parseNetwork(String(body.network ?? "tiktok")) ?? "tiktok";
  const parsed = parseAccountsText(typeof body.text === "string" ? body.text.slice(0, 50_000) : "", def, 200);
  if (!parsed.accounts.length) return Response.json({ error: "No encontramos cuentas válidas.", invalid: parsed.invalid }, { status: 400 });
  const { count } = await db().from("farm_accounts").select("id", { count: "exact", head: true }).eq("user_id", esp.owner);
  if ((count ?? 0) >= MAX_FARM_ACCOUNTS) {
    return Response.json({ error: `Máximo ${MAX_FARM_ACCOUNTS} cuentas.` }, { status: 400 });
  }
  const { data, error } = await db().from("farm_accounts")
    .upsert(parsed.accounts.map((a) => ({ user_id: esp.owner, handle: a.handle, network: a.network, persona_id: personaId })), { onConflict: "user_id,network,handle" })
    .select("id, handle, network, persona_id, notes");
  if (error) return errorServidor("cuentas POST", error);
  return Response.json({ cuentas: data ?? [], invalid: parsed.invalid, duplicates: parsed.duplicates });
}
