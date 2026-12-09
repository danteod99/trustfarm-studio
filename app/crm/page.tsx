import { redirect } from "next/navigation";

// Enlace viejo: la herramienta ahora vive en Editar → Revisar y enviar.
export default function CrmViejo() {
  redirect("/editar/revisar");
}
