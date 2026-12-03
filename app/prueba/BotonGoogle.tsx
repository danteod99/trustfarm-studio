"use client";

import { useState } from "react";
import { createBrowserSupabase } from "@/app/lib/supabase/browser";

// Botón de la landing /prueba: abre directo el registro con Google (sin pasar por /entrar).
// Al volver, /auth/callback lee la cookie tf_next y lleva a /creditos?oferta=1 para pagar el $1.
const SIGUIENTE = "/creditos?oferta=1";

export function LogoGoogle({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden className="shrink-0">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

export default function BotonGoogle({ className = "", children }: { className?: string; children: React.ReactNode }) {
  const [cargando, setCargando] = useState(false);
  async function registrar() {
    if (cargando) return;
    setCargando(true);
    document.cookie = `tf_next=${encodeURIComponent(SIGUIENTE)}; path=/; max-age=900; samesite=lax; secure`;
    const { error } = await createBrowserSupabase().auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/auth/callback`, queryParams: { prompt: "select_account" } },
    });
    // Si Google no abre, queda el registro normal como respaldo
    if (error) window.location.href = `/entrar?modo=registro&next=${encodeURIComponent(SIGUIENTE)}`;
  }
  return (
    <button type="button" onClick={registrar} disabled={cargando} className={`${className} disabled:opacity-70`}>
      {children}
    </button>
  );
}
