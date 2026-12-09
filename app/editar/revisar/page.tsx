import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getUser } from "@/app/lib/auth";
import Revisar from "@/app/editar/revisar/Revisar";

export const metadata = { title: "Revisar y enviar a la granja" };
export const dynamic = "force-dynamic";

export default async function RevisarPage() {
  const user = await getUser();
  if (!user) redirect("/entrar?next=/editar/revisar");
  return (
    <Suspense>
      <Revisar />
    </Suspense>
  );
}
