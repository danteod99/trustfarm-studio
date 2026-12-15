import { Suspense } from "react";
import Credits from "@/app/creditos/Credits";
import { criptoActivo } from "@/app/lib/nowpayments";

export const metadata = { title: "Créditos" };

export default function CreditosPage() {
  return (
    <Suspense>
      {/* Sin NOWPAYMENTS_API_KEY + NOWPAYMENTS_IPN_SECRET no se muestran los botones de cripto. */}
      <Credits cripto={criptoActivo()} />
    </Suspense>
  );
}
