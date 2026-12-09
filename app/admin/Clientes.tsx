"use client";

import { useEffect, useMemo, useState } from "react";

interface Cliente {
  id: string;
  email: string;
  nombre: string;
  origen: "studio" | "trustmind";
  alta: string;
  ultimoIngreso: string | null;
  creditos: number;
  pagadoUsd: number;
  compras: number;
  generaciones: number;
  ultimaGeneracion: string | null;
  plan: "activo" | "cancela" | null;
  pro: { hasta: string | null } | null;
}

type Filtro = "todos" | "pagaron" | "plan" | "pro" | "sin-usar";
const FILTROS: [Filtro, string][] = [
  ["todos", "Todos"],
  ["pagaron", "Pagaron"],
  ["plan", "Plan mensual"],
  ["pro", "Pro"],
  ["sin-usar", "Sin generar"],
];

const dia = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("es", { day: "numeric", month: "short", year: "2-digit" }) : "—");
const usd = (n: number) => `$${n.toFixed(2)}`;

function Plan({ c }: { c: Cliente }) {
  if (!c.plan) return <span className="text-mute">—</span>;
  return <span className={c.plan === "activo" ? "text-brand-2" : "text-amber-400"}>{c.plan === "activo" ? "Activo" : "Cancela al final"}</span>;
}

/** Activar / extender / quitar TrustFarm Studio Pro (se cobra por WhatsApp; aquí solo se marca). */
function ProControl({ c, onCambio }: { c: Cliente; onCambio: (pro: Cliente["pro"]) => void }) {
  const [meses, setMeses] = useState("1");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const enviar = async (accion: "activar" | "quitar") => {
    if (accion === "quitar" && !confirm(`¿Quitar Pro a ${c.email}? Pierde «Revisar y enviar» y sus editores al instante.`)) return;
    setBusy(true); setMsg(null);
    const r = await fetch("/api/admin/pro", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: c.id, accion, meses: meses === "sin" ? null : Number(meses) }),
    });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { setMsg(d.error || "Falló."); return; }
    onCambio(d.pro ?? null);
    if (d.meses_acreditados) setMsg(`+${d.meses_acreditados} mes(es) de créditos`);
  };
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {c.pro && <span className="text-brand-2">{c.pro.hasta ? `Hasta ${dia(c.pro.hasta)}` : "Sin vencimiento"}</span>}
      <select value={meses} onChange={(e) => setMeses(e.target.value)} disabled={busy} className="input !w-auto !px-2 !py-1 text-xs">
        <option value="1">1 mes</option>
        <option value="3">3 meses</option>
        <option value="6">6 meses</option>
        <option value="12">12 meses</option>
        <option value="sin">Sin vencimiento</option>
      </select>
      <button onClick={() => enviar("activar")} disabled={busy} className="btn-ghost !px-2 !py-1 text-xs">{c.pro ? "Extender" : "Activar Pro"}</button>
      {c.pro && <button onClick={() => enviar("quitar")} disabled={busy} className="!px-1 text-xs text-red-400 hover:underline">Quitar</button>}
      {msg && <span className="text-mute">{msg}</span>}
    </div>
  );
}

/** Lista de clientes del Studio con búsqueda y filtros. «Regalar» llena el formulario de créditos. */
export default function Clientes({ onRegalar }: { onRegalar: (email: string) => void }) {
  const [clientes, setClientes] = useState<Cliente[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const [mostrar, setMostrar] = useState(50);

  useEffect(() => {
    fetch("/api/admin/clientes", { cache: "no-store" }).then(async (r) => {
      const d = await r.json().catch(() => ({}));
      if (r.ok) setClientes(d.clientes);
      else setError(d.error || "No se pudo cargar la lista.");
    });
  }, []);

  const lista = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (clientes ?? []).filter(
      (c) =>
        (!t || c.email.toLowerCase().includes(t) || c.nombre.toLowerCase().includes(t)) &&
        (filtro === "todos" ||
          (filtro === "pagaron" && c.compras > 0) ||
          (filtro === "plan" && !!c.plan) ||
          (filtro === "pro" && !!c.pro) ||
          (filtro === "sin-usar" && c.generaciones === 0))
    );
  }, [clientes, q, filtro]);

  const cambiarPro = (id: string, pro: Cliente["pro"]) => setClientes((cs) => (cs ?? []).map((c) => (c.id === id ? { ...c, pro } : c)));

  const total = clientes ?? [];
  const resumen: [string, string | number][] = [
    ["Clientes", total.length],
    ["Pagaron", total.filter((c) => c.compras > 0).length],
    ["Plan mensual", total.filter((c) => c.plan).length],
    ["Pro", total.filter((c) => c.pro).length],
    ["Cobrado total", usd(total.reduce((s, c) => s + c.pagadoUsd, 0))],
  ];

  const regalar = (c: Cliente) => (
    <button className="btn-ghost !px-3 !py-1.5 text-xs" onClick={() => onRegalar(c.email)}>
      Regalar
    </button>
  );

  return (
    <section className="card p-5">
      <h2 className="font-semibold">Clientes</h2>

      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {resumen.map(([k, v]) => (
          <div key={k} className="rounded-xl border border-line p-3">
            <p className="text-xs uppercase tracking-wider text-mute">{k}</p>
            <p className="mt-0.5 text-lg font-bold">{clientes ? v : "—"}</p>
          </div>
        ))}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <input
          className="input grow sm:!w-auto"
          placeholder="Buscar por correo o nombre"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setMostrar(50);
          }}
        />
        {FILTROS.map(([id, label]) => (
          <button
            key={id}
            onClick={() => {
              setFiltro(id);
              setMostrar(50);
            }}
            className={`chip ${filtro === id ? "chip-on" : ""}`}
          >
            {label}
          </button>
        ))}
      </div>

      {error && (
        <p role="alert" className="mt-3 text-sm text-red-400">
          {error}
        </p>
      )}
      {!clientes && !error && <p className="mt-3 text-sm text-mute">Cargando…</p>}
      {clientes && !lista.length && <p className="mt-3 text-sm text-mute">Ningún cliente con ese filtro.</p>}

      {/* Móvil: tarjetas apiladas */}
      <ul className="mt-3 space-y-3 md:hidden">
        {lista.slice(0, mostrar).map((c) => (
          <li key={c.id} className="rounded-xl border border-line p-3 text-sm">
            <p className="break-all font-medium">{c.email}</p>
            {c.nombre && <p className="text-xs text-mute">{c.nombre}</p>}
            <p className="mt-2 text-xs">
              {c.creditos} créditos · pagó {usd(c.pagadoUsd)} ({c.compras}) · {c.generaciones} generaciones
            </p>
            <p className="text-xs text-mute">
              Alta {dia(c.alta)} · última generación {dia(c.ultimaGeneracion)} · {c.origen === "studio" ? "Studio" : "viene de trustmind"}
            </p>
            <p className="text-xs">
              Plan: <Plan c={c} />
            </p>
            <div className="mt-2"><ProControl c={c} onCambio={(pro) => cambiarPro(c.id, pro)} /></div>
            <div className="mt-2">{regalar(c)}</div>
          </li>
        ))}
      </ul>

      {/* Pantallas grandes: tabla */}
      <div className="mt-3 hidden overflow-x-auto md:block">
        <table className="w-full text-sm">
          <thead className="text-left text-mute">
            <tr>
              <th className="py-2">Cliente</th>
              <th>Alta</th>
              <th>Créditos</th>
              <th>Pagado</th>
              <th>Plan</th>
              <th>Pro</th>
              <th>Generaciones</th>
              <th>Última</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {lista.slice(0, mostrar).map((c) => (
              <tr key={c.id} className="border-t border-line">
                <td className="py-2 pr-3">
                  {c.email}
                  <span className="block text-xs text-mute">
                    {c.nombre ? `${c.nombre} · ` : ""}
                    {c.origen === "studio" ? "Studio" : "viene de trustmind"}
                  </span>
                </td>
                <td className="pr-3 text-xs">{dia(c.alta)}</td>
                <td className="pr-3">{c.creditos}</td>
                <td className="pr-3">
                  {usd(c.pagadoUsd)} {c.compras > 0 && <span className="text-xs text-mute">({c.compras})</span>}
                </td>
                <td className="pr-3 text-xs">
                  <Plan c={c} />
                </td>
                <td className="pr-3 text-xs">
                  <ProControl c={c} onCambio={(pro) => cambiarPro(c.id, pro)} />
                </td>
                <td className="pr-3">{c.generaciones}</td>
                <td className="pr-3 text-xs">{dia(c.ultimaGeneracion)}</td>
                <td>{regalar(c)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {lista.length > mostrar && (
        <button className="btn-ghost mt-3" onClick={() => setMostrar(mostrar + 50)}>
          Ver más ({lista.length - mostrar})
        </button>
      )}
    </section>
  );
}
