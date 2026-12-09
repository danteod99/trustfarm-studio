import { getUser, UNAUTHORIZED } from "@/app/lib/auth";
import { MAX_FARM_ACCOUNTS } from "@/app/lib/granja";
import { puede } from "@/app/lib/crm-core";
import { NO_ESPACIO, db, errorServidor, espacioDe, espacioPedido } from "@/app/lib/crm";
import { normalizarPlantilla } from "@/app/lib/plantillas";
import { SIN_PRO } from "@/app/lib/pro";

export const dynamic = "force-dynamic";

// Plantillas por cuenta (Editar → Crear por cuenta). Columna farm_accounts.plantilla (supabase/20_plantillas_cuenta.sql).

const sinColumna = (e: { code?: string; message?: string } | null) =>
  !!e && (e.code === "42703" || e.code === "PGRST204") && /plantilla/.test(e.message ?? "");

const FALTA_SQL20 = () =>
  Response.json({ error: "Las plantillas aún no están activadas: falta correr supabase/20_plantillas_cuenta.sql.", missingTable: true }, { status: 503 });

// GET ?espacio= → { plantillas: { [cuentaId]: Plantilla } } (siempre completas: lo no guardado sale por defecto).
export async function GET(req: Request) {
  const user = await getUser();
  if (!user) return UNAUTHORIZED();
  const esp = await espacioDe(user, espacioPedido(req));
  if (!esp) return NO_ESPACIO();
  if (!esp.pro) return SIN_PRO(esp.rol === "editor");
  const { data, error } = await db().from("farm_accounts").select("id, plantilla").eq("user_id", esp.owner).limit(MAX_FARM_ACCOUNTS);
  if (sinColumna(error)) {
    // Sin el SQL 20 se trabaja igual con las plantillas por defecto (no se pueden guardar).
    const { data: c, error: e2 } = await db().from("farm_accounts").select("id").eq("user_id", esp.owner).limit(MAX_FARM_ACCOUNTS);
    if (e2) return errorServidor("plantillas GET", e2);
    return Response.json({ plantillas: Object.fromEntries((c ?? []).map((x) => [x.id, normalizarPlantilla({}, x.id)])), faltaSql: true });
  }
  if (error) return errorServidor("plantillas GET", error);
  return Response.json({ plantillas: Object.fromEntries((data ?? []).map((x) => [x.id, normalizarPlantilla(x.plantilla, x.id)])) });
}

// PUT body: { espacio?, cuenta_id, plantilla } → guarda la plantilla normalizada de esa cuenta.
export async function PUT(req: Request) {
  const user = await getUser();
  if (!user) return UNAUTHORIZED();
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const esp = await espacioDe(user, espacioPedido(req, body));
  if (!esp || !puede(esp.rol, "personas")) return NO_ESPACIO();
  if (!esp.pro) return SIN_PRO(esp.rol === "editor");
  const id = typeof body.cuenta_id === "string" ? body.cuenta_id : "";
  if (!id) return Response.json({ error: "Elige una cuenta." }, { status: 400 });
  const plantilla = normalizarPlantilla(body.plantilla, id);
  const { data, error } = await db().from("farm_accounts").update({ plantilla }).eq("id", id).eq("user_id", esp.owner).select("id").maybeSingle();
  if (sinColumna(error)) return FALTA_SQL20();
  if (error) return errorServidor("plantillas PUT", error);
  if (!data) return Response.json({ error: "No existe esa cuenta." }, { status: 404 });
  return Response.json({ plantilla });
}
