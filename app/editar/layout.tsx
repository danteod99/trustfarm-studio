import { Suspense } from "react";
import MenuEditar from "@/app/editar/MenuEditar";
import { EditarProvider } from "@/app/editar/EditarContexto";
import { CuentaProvider } from "@/app/editar/CuentaContexto";
import BarraCuenta from "@/app/editar/BarraCuenta";

// Editar funciona como el Estudio: panel fijo a la izquierda (herramientas y granja) y el trabajo a la derecha.
export default function EditarLayout({ children }: { children: React.ReactNode }) {
  return (
    <EditarProvider>
      <CuentaProvider>
      <div className="mx-auto grid max-w-7xl gap-6 px-4 py-8 lg:grid-cols-[280px_1fr]">
        <Suspense fallback={<div className="card h-40 animate-pulse" />}>
          <MenuEditar />
        </Suspense>
        {/* Las herramientas traen su propio margen: aquí se anula para que llenen la columna. */}
        <div className="min-w-0">
          <Suspense fallback={null}><BarraCuenta /></Suspense>
          <div className="[&>div:first-child]:!mx-0 [&>div:first-child]:!max-w-none [&>div:first-child]:!px-0 [&>div:first-child]:!py-0">
            {children}
          </div>
        </div>
      </div>
      </CuentaProvider>
    </EditarProvider>
  );
}
