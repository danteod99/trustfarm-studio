import { redirect } from "next/navigation";
import { getUser } from "@/app/lib/auth";
import Crm from "@/app/crm/Crm";

export const metadata = { title: "CRM de videos" };
export const dynamic = "force-dynamic";

export default async function CrmPage() {
  const user = await getUser();
  if (!user) redirect("/entrar?next=/crm");
  return <Crm />;
}
