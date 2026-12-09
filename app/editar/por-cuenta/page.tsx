import PorCuenta from "@/app/editar/por-cuenta/PorCuenta";
import { EDITAR_PRECIOS } from "@/app/lib/editar";

export const metadata = { title: "Crear por cuenta" };

export default function PorCuentaPage() {
  return <PorCuenta subsCost={EDITAR_PRECIOS.transcripcion} />;
}
