"use client";

import { Crown, MessageCircle } from "lucide-react";

// Tarjeta para quien no tiene TrustFarm Studio Pro (sin precio: se cotiza por WhatsApp).
export default function TarjetaPro({ whatsapp, editor }: { whatsapp: string; editor: boolean }) {
  return (
    <div className="card space-y-4 border-sky-400/40 bg-sky-400/5 p-6">
      <p className="flex items-center gap-2 text-sm font-semibold text-sky-300"><Crown size={16} /> TrustFarm Studio Pro</p>
      {editor ? (
        <p className="text-sm text-mute">La granja que te invitó ya no tiene Pro. Pídele al dueño que lo renueve para seguir subiendo y aprobando videos.</p>
      ) : (
        <>
          <h2 className="text-xl font-bold">Gestiona tu granja con tu equipo</h2>
          <ul className="space-y-1.5 text-sm text-mute">
            <li>• Personas con sus cuentas de TikTok, Instagram, Facebook y YouTube Shorts</li>
            <li>• Invita editores: suben, revisan y aprueban los videos</li>
            <li>• Vista previa de cómo se ve cada video en cada red</li>
            <li>• Lo aprobado llega solo a tu granja con TrustFarm Desktop</li>
            <li>• Incluye los créditos del Plan mensual cada mes</li>
          </ul>
          <p className="text-sm">Consulta el precio y actívalo por WhatsApp.</p>
          {whatsapp && (
            <a href={whatsapp} target="_blank" rel="noopener noreferrer" className="btn-primary w-fit">
              <MessageCircle size={15} /> Activar Pro por WhatsApp
            </a>
          )}
        </>
      )}
    </div>
  );
}
