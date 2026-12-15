"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Bitcoin, CalendarClock, CheckCircle2, Clock, Loader2, Repeat, ShieldCheck } from "lucide-react";
import { CRIPTO_MIN_USD, OFERTA_PRUEBA_ACTIVA, PACKS, PACK_PRUEBA, PLAN, PRO_CRIPTO, getPack } from "@/app/lib/catalog";
import { eventoStudio } from "@/app/lib/pixel";

interface Me {
  balance: number;
  subscription: { status: string; periodEnd: string | null; cancelAtPeriodEnd: boolean } | null;
  ledger: { delta: number; balance_after: number | null; reason: string; created_at: string }[];
}

const REASON: Record<string, string> = {
  stripe: "Compra de créditos",
  refund: "Devolución por generación fallida",
  admin: "Créditos de regalo",
  cripto: "Compra con cripto",
  pro: "Créditos del mes (Pro)",
};

function reasonLabel(r: string) {
  if (REASON[r]) return REASON[r];
  if (r.startsWith("gen:")) return "Generación";
  return r;
}

export default function Credits({ cripto = false }: { cripto?: boolean }) {
  const params = useSearchParams();
  // Vuelta de NOWPayments: el pago se acredita cuando la red lo confirma (IPN), puede tardar minutos.
  const criptoOk = params.get("cripto") === "ok";
  const planOk = params.get("plan") === "ok";
  const oferta = OFERTA_PRUEBA_ACTIVA && params.get("oferta") === "1";
  const paid = params.get("pago") === "ok" || planOk;
  const [me, setMe] = useState<Me | null>(null);
  const [buying, setBuying] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let tries = 0;
    let stop = false;
    async function load() {
      const r = await fetch("/api/me");
      if (r.ok && !stop) setMe(await r.json());
    }
    load();
    // Al volver de Stripe el webhook puede tardar unos segundos en acreditar; con cripto, minutos.
    const t = paid || criptoOk
      ? setInterval(() => {
          if (++tries > (criptoOk ? 40 : 6)) return clearInterval(t);
          load();
        }, criptoOk ? 15000 : 3000)
      : undefined;
    return () => {
      stop = true;
      if (t) clearInterval(t);
    };
  }, [paid, criptoOk]);

  /** Pago con cripto (NOWPayments): el servidor arma la factura con el precio del catálogo y redirige. */
  async function buyCripto(tipo: "creditos" | "pro30", pack?: string) {
    const key = `cripto:${pack ?? tipo}`;
    setBuying(key);
    setError(null);
    const r = await fetch("/api/nowpayments/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tipo, pack }),
    });
    const d = await r.json().catch(() => ({}));
    if (d.url) {
      const p = pack ? getPack(pack) : null;
      eventoStudio("InitiateCheckout", p
        ? { content_name: `Paquete ${p.name} (cripto)`, value: p.priceUsd, currency: "USD" }
        : { content_name: `${PRO_CRIPTO.name} (cripto)`, value: PRO_CRIPTO.priceUsd, currency: "USD" });
      window.location.href = d.url;
    } else {
      setError(d.error || "No se pudo iniciar el pago con cripto.");
      setBuying(null);
    }
  }

  async function go(path: string, key: string) {
    setBuying(key);
    setError(null);
    const r = await fetch(path, { method: "POST" });
    const d = await r.json().catch(() => ({}));
    if (d.url) {
      if (key === "plan") eventoStudio("InitiateCheckout", { content_name: PLAN.name, value: PLAN.priceUsd, currency: "USD" });
      window.location.href = d.url;
    } else {
      setError(d.error || "No se pudo continuar.");
      setBuying(null);
    }
  }

  const sub = me?.subscription;
  const subActive = !!sub && ["active", "trialing", "past_due"].includes(sub.status);
  const fecha = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("es", { day: "numeric", month: "long" }) : "");

  async function buy(pack: string) {
    setBuying(pack);
    setError(null);
    const r = await fetch("/api/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pack }),
    });
    const d = await r.json().catch(() => ({}));
    if (d.url) {
      const p = getPack(pack);
      if (p) eventoStudio("InitiateCheckout", { content_name: `Paquete ${p.name}`, value: p.priceUsd, currency: "USD" });
      window.location.href = d.url;
    }
    else {
      setError(d.error || "No se pudo iniciar el pago.");
      setBuying(null);
    }
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Créditos</h1>
          <p className="mt-1 text-mute">Plan mensual o paquetes sueltos. Los créditos no vencen.</p>
        </div>
        <div className="card px-5 py-3 text-right">
          <p className="text-xs uppercase tracking-wider text-mute">Tu saldo</p>
          <p className="text-2xl font-extrabold">{me ? me.balance : "—"} créditos</p>
        </div>
      </div>

      {oferta && !paid && (
        <div className="card mt-6 flex flex-wrap items-center justify-between gap-4 border-brand p-6">
          <div>
            <p className="text-xs uppercase tracking-wider text-brand-2">Oferta de bienvenida · una por cuenta</p>
            <p className="mt-1 text-3xl font-extrabold">${PACK_PRUEBA.priceUsd} <span className="text-base font-medium text-mute">por {PACK_PRUEBA.credits} créditos</span></p>
            <p className="mt-1 text-sm text-mute">Alcanzan para unas 10 imágenes o 2 videos largos cortados en clips (multiclipping).</p>
          </div>
          <button onClick={() => buy(PACK_PRUEBA.id)} disabled={!!buying} className="btn-primary !px-6 !py-3">
            {buying === PACK_PRUEBA.id ? <Loader2 size={15} className="animate-spin" /> : null} Probar por $1
          </button>
        </div>
      )}

      {paid && (
        <p className="mt-6 flex items-center gap-2 rounded-xl bg-emerald-500/10 p-3 text-sm text-emerald-300">
          <CheckCircle2 size={16} />{" "}
          {planOk ? `¡Bienvenido al plan mensual! Tus ${PLAN.credits} créditos se acreditan en unos segundos.` : "¡Pago recibido! Tus créditos se acreditan en unos segundos."}
        </p>
      )}
      {criptoOk && (
        <p className="mt-6 flex items-center gap-2 rounded-xl bg-sky-500/10 p-3 text-sm text-sky-300">
          <Clock size={16} /> Pago en proceso: se acredita automáticamente cuando se confirme en la red (puede tardar unos minutos).
        </p>
      )}
      {error && <p className="mt-6 rounded-xl bg-red-500/10 p-3 text-sm text-red-300">{error}</p>}

      {/* Plan mensual */}
      <div id="plan" className="card mt-8 grid scroll-mt-24 items-center gap-6 border-brand/60 bg-gradient-to-br from-brand/15 to-transparent p-6 sm:grid-cols-[1fr_auto]">
        <div>
          <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-brand-2">
            <Repeat size={14} /> {PLAN.name} · el que más rinde
          </p>
          <p className="mt-2 text-3xl font-extrabold">
            ${PLAN.priceUsd}
            <span className="text-base font-medium text-mute"> / mes</span>
          </p>
          <p className="mt-1 text-sm text-mute">
            {PLAN.credits} créditos cada mes <span className="text-brand-2">({PLAN.bonus} vs. paquetes)</span> · se acumulan y no
            vencen · cancelas cuando quieras
          </p>
          {subActive && (
            <p className="mt-3 flex items-center gap-2 text-sm text-emerald-300">
              <CalendarClock size={15} />
              {sub!.cancelAtPeriodEnd
                ? `Cancelado: sigue activo hasta el ${fecha(sub!.periodEnd)} y no se renueva.`
                : `Activo. Se renueva el ${fecha(sub!.periodEnd)} con ${PLAN.credits} créditos nuevos.`}
              {sub!.status === "past_due" && " Hay un pago pendiente: actualiza tu tarjeta."}
            </p>
          )}
        </div>
        <div className="flex flex-col items-stretch gap-2">
          {subActive ? (
            <button onClick={() => go("/api/suscripcion/portal", "portal")} disabled={!!buying} className="btn-ghost !px-6 !py-3">
              {buying === "portal" ? <Loader2 size={15} className="animate-spin" /> : null} Gestionar plan
            </button>
          ) : (
            <button onClick={() => go("/api/suscripcion", "plan")} disabled={!!buying || !me} className="btn-primary !px-6 !py-3">
              {buying === "plan" ? <Loader2 size={15} className="animate-spin" /> : null} Suscribirme
            </button>
          )}
          {cripto && (
            <button
              onClick={() => buyCripto("pro30")}
              disabled={!!buying || !me}
              title={`Pago único, sin renovación: 30 días de TrustFarm Studio Pro con ${PLAN.credits} créditos.`}
              className="btn-ghost !px-6 !py-2 text-sm"
            >
              {buying === "cripto:pro30" ? <Loader2 size={14} className="animate-spin" /> : <Bitcoin size={14} />} Pagar 30 días con cripto
            </button>
          )}
        </div>
      </div>
      {cripto && (
        <p className="mt-2 text-xs text-mute">
          Con cripto es un pago único de 30 días (no se renueva): activa TrustFarm Studio Pro con {PLAN.credits} créditos. Si ya tienes Pro, se suma desde
          la fecha en que vence. No cambia tu suscripción con tarjeta.
        </p>
      )}

      <h2 id="paquetes" className="mt-10 scroll-mt-24 text-lg font-semibold">O compra un paquete suelto</h2>
      <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {PACKS.map((p) => (
          <div key={p.id} className={`card flex flex-col p-6 ${p.popular ? "border-brand" : ""}`}>
            <h3 className="font-semibold">{p.name}</h3>
            <p className="mt-3 text-3xl font-extrabold">${p.priceUsd}</p>
            <p className="mt-1 flex-1 text-sm text-mute">
              {p.credits.toLocaleString("es")} créditos {p.bonus && <span className="text-brand-2">({p.bonus})</span>}
            </p>
            <button onClick={() => buy(p.id)} disabled={!!buying} className={`mt-5 ${p.popular ? "btn-primary" : "btn-ghost"}`}>
              {buying === p.id ? <Loader2 size={15} className="animate-spin" /> : null}
              Comprar
            </button>
            {cripto && p.priceUsd >= CRIPTO_MIN_USD && (
              <button onClick={() => buyCripto("creditos", p.id)} disabled={!!buying} className="btn-ghost mt-2 !py-1.5 text-sm">
                {buying === `cripto:${p.id}` ? <Loader2 size={14} className="animate-spin" /> : <Bitcoin size={14} />} Pagar con cripto
              </button>
            )}
          </div>
        ))}
      </div>
      <p className="mt-4 flex items-center gap-2 text-sm text-mute">
        <ShieldCheck size={15} /> Pago seguro con tarjeta a través de Stripe. El plan se renueva cada mes hasta que lo canceles.
        {cripto && ` También aceptamos cripto (NOWPayments) desde US$${CRIPTO_MIN_USD}: se acredita al confirmarse en la red.`}
      </p>

      <h2 className="mt-12 text-lg font-semibold">Movimientos</h2>
      <div className="card mt-3 divide-y divide-line">
        {!me?.ledger.length ? (
          <p className="p-5 text-sm text-mute">Sin movimientos todavía.</p>
        ) : (
          me.ledger.map((l, i) => (
            <div key={i} className="flex items-center justify-between p-4 text-sm">
              <div>
                <p>{reasonLabel(l.reason)}</p>
                <p className="text-xs text-mute">{new Date(l.created_at).toLocaleString("es")}</p>
              </div>
              <span className={l.delta > 0 ? "font-semibold text-emerald-400" : "text-mute"}>
                {l.delta > 0 ? "+" : ""}
                {l.delta}
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
