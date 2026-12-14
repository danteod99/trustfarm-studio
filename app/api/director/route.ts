import { getUser, UNAUTHORIZED } from "@/app/lib/auth";
import { supabaseAdmin } from "@/app/lib/supabase/admin";

export const dynamic = "force-dynamic";

const COLS = "id, titulo, fuente, config, status, error, created_at, updated_at, escenas";

// GET: lista los últimos proyectos del Director IA del usuario.
export async function GET() {
  const user = await getUser();
  if (!user) return UNAUTHORIZED();
  const { data, error } = await supabaseAdmin()
    .from("ai_director_projects")
    .select(COLS)
    .eq("user_id", user.id)
    .order("updated_at", { ascending: false })
    .limit(20);
  if (error) {
    // Si aún no se aplicó supabase/21_director_ia.sql, avisa de forma clara sin romper la página.
    const msg = error.message?.includes("ai_director_projects")
      ? "Falta aplicar la migración SQL 21_director_ia.sql en Supabase."
      : "No se pudieron cargar tus proyectos.";
    return Response.json({ projects: [], activo: !!process.env.GEMINI_API_KEY, warning: msg });
  }
  const projects = (data ?? []).map((p) => ({
    id: p.id,
    titulo: p.titulo,
    fuente: p.fuente,
    config: p.config,
    status: p.status,
    error: p.error,
    escenasCount: Array.isArray(p.escenas) ? p.escenas.length : 0,
    created_at: p.created_at,
    updated_at: p.updated_at,
  }));
  return Response.json({ projects, activo: !!process.env.GEMINI_API_KEY });
}
