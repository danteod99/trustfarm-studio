import Director from "@/app/estudio/director/Director";
import { getUser, isAdminEmail } from "@/app/lib/auth";
import { getBalance } from "@/app/lib/credits";
import { EDITAR_PRECIOS } from "@/app/lib/editar";

export const metadata = { title: "Director IA" };

export default async function DirectorPage() {
  const user = await getUser();
  const balance = user ? await getBalance(user.id) : 0;
  return (
    <Director
      initialBalance={balance}
      free={isAdminEmail(user?.email)}
      precioAnalizar={EDITAR_PRECIOS.directorAnalizar}
      precioDescargar={EDITAR_PRECIOS.descargar}
    />
  );
}
