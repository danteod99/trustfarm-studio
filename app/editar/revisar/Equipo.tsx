"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, Mail, Trash2 } from "lucide-react";
import { ErrorBox } from "@/app/editar/ToolHeader";

interface Miembro { id: string; email: string; status: "invited" | "active"; created_at: string; accepted_at: string | null }

// Equipo de mi granja: invito editores por correo. Entran a trustfarm.online con ese correo y ven mis videos y personas.
export default function Equipo() {
  const [equipo, setEquipo] = useState<Miembro[] | null>(null);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    const r = await fetch("/api/crm/equipo", { cache: "no-store" });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { setError(d.error || "No se pudo cargar el equipo."); setEquipo([]); return; }
    setEquipo(d.equipo ?? []);
  }, []);
  useEffect(() => { cargar(); }, [cargar]);

  const invitar = async () => {
    if (!email.trim() || busy) return;
    setBusy(true); setError(null); setMsg(null);
    const r = await fetch("/api/crm/equipo", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email }) });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { setError(d.error || "No se pudo invitar."); return; }
    setMsg(d.nuevo ? `Listo. Pídele a ${email.trim()} que entre a trustfarm.online con ese correo y abra Editar → Revisar y enviar.` : "Ese correo ya estaba en tu equipo.");
    setEmail("");
    cargar();
  };

  const quitar = async (m: Miembro) => {
    if (!confirm(`¿Quitar a ${m.email}? Deja de ver tus videos y personas al instante.`)) return;
    const r = await fetch(`/api/crm/equipo/${m.id}`, { method: "DELETE" });
    if (r.ok) cargar(); else setError("No se pudo quitar.");
  };

  return (
    <div className="space-y-5">
      <div className="card space-y-3 p-5">
        <div>
          <h2 className="font-semibold">Invitar editor</h2>
          <p className="mt-1 text-xs text-mute">
            El editor sube videos, crea personas y cuentas, y puede aprobar o desaprobar videos (lo aprobado se envía a tu granja).
            No ve tus créditos, pagos ni el resto de tu cuenta. Tu TrustFarm Desktop debe tener abierta TU sesión para recoger los envíos.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} onKeyDown={(e) => e.key === "Enter" && invitar()} placeholder="correo@del-editor.com" className="input min-w-[240px] flex-1" />
          <button onClick={invitar} disabled={busy || !email.trim()} className="btn-primary">
            {busy ? <Loader2 size={15} className="animate-spin" /> : <Mail size={15} />} Invitar
          </button>
        </div>
        {msg && <p className="text-sm text-emerald-400">✓ {msg}</p>}
      </div>

      {error && <ErrorBox msg={error} onClose={() => setError(null)} />}

      <div className="card p-5">
        <h2 className="mb-3 font-semibold">Mi equipo</h2>
        {equipo === null ? (
          <p className="text-sm text-mute"><Loader2 size={14} className="mr-2 inline animate-spin" />Cargando…</p>
        ) : !equipo.length ? (
          <p className="text-sm text-mute">Aún no invitas a nadie.</p>
        ) : (
          <ul className="divide-y divide-line">
            {equipo.map((m) => (
              <li key={m.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                <span>
                  {m.email}{" "}
                  <span className={`ml-1 rounded-md px-1.5 py-0.5 text-xs ${m.status === "active" ? "bg-emerald-400/15 text-emerald-300" : "bg-amber-400/15 text-amber-300"}`}>
                    {m.status === "active" ? "Activo" : "Invitado (aún no entra)"}
                  </span>
                </span>
                <button onClick={() => quitar(m)} aria-label={`Quitar ${m.email}`} className="p-1 text-mute hover:text-red-400"><Trash2 size={15} /></button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
