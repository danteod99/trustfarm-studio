import { getUser, UNAUTHORIZED } from "@/app/lib/auth";
import { supabaseAdmin } from "@/app/lib/supabase/admin";

export const dynamic = "force-dynamic";

export interface ResumenActivo {
  id: string;
  tipo: "variaciones" | "clips" | "perfil" | "descargar";
  href: string;
  nombre: string;
  status: string;
  progress: string | null;
}

function mapTipo(raw: unknown): { tipo: ResumenActivo["tipo"]; href: string } {
  if (raw === "variaciones") return { tipo: "variaciones", href: "/editar/variaciones" };
  if (raw === "perfil" || raw === "descargar") return { tipo: raw, href: "/editar/perfil" };
  return { tipo: "clips", href: "/editar/clips" };
}

// GET: resumen liviano de trabajos en curso en la nube para el indicador global de MenuEditar.
export async function GET() {
  const user = await getUser();
  if (!user?.email) return UNAUTHORIZED();
  const email = user.email.toLowerCase();
  const { data, error } = await supabaseAdmin()
    .from("clip_jobs")
    .select("id, nombre, status, progress, options")
    .eq("user_email", email)
    .in("status", ["subiendo", "pendiente", "procesando"])
    .order("created_at", { ascending: false })
    .limit(12);

  if (error) return Response.json({ activos: [] });

  const activos: ResumenActivo[] = (data ?? []).map((row) => {
    const tipoRaw = (row.options as { tipo?: unknown } | null)?.tipo;
    const { tipo, href } = mapTipo(tipoRaw);
    return {
      id: row.id,
      tipo,
      href,
      nombre: row.nombre || "video",
      status: row.status,
      progress: row.progress ?? null,
    };
  });

  return Response.json({ activos });
}
