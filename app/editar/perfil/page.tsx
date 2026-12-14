import Perfil from "@/app/editar/perfil/Perfil";
import { DESCARGAR_LIMITE_DIARIO, EDITAR_PRECIOS, PERFIL_LIMITE_DIARIO } from "@/app/lib/editar";

export const metadata = { title: "TikTok e Instagram" };

export default function PerfilPage() {
  return (
    <Perfil
      precio={EDITAR_PRECIOS.perfil}
      precioVariacion={EDITAR_PRECIOS.perfilVariacion}
      limite={PERFIL_LIMITE_DIARIO}
      precioLink={EDITAR_PRECIOS.descargar}
      precioLinkVariacion={EDITAR_PRECIOS.descargarVariacion}
      limiteLink={DESCARGAR_LIMITE_DIARIO}
    />
  );
}
