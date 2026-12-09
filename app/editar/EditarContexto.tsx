"use client";

import { createContext, useCallback, useContext, useRef, useState } from "react";

// Videos que el editor subió en /editar y que la herramienta elegida toma al abrirse (el layout no se desmonta al
// navegar entre herramientas, así el archivo pasa sin volver a subirlo).
interface Ctx {
  pendientes: File[];
  dejar: (files: File[]) => void;
  /** Entrega los videos pendientes una sola vez (la herramienta los toma y quedan vacíos). */
  tomar: () => File[];
}

const EditarCtx = createContext<Ctx>({ pendientes: [], dejar: () => {}, tomar: () => [] });

export function EditarProvider({ children }: { children: React.ReactNode }) {
  const [pendientes, setPendientes] = useState<File[]>([]);
  const ref = useRef<File[]>([]);
  const dejar = useCallback((files: File[]) => { ref.current = files; setPendientes(files); }, []);
  const tomar = useCallback(() => { const f = ref.current; ref.current = []; setPendientes([]); return f; }, []);
  return <EditarCtx.Provider value={{ pendientes, dejar, tomar }}>{children}</EditarCtx.Provider>;
}

export const useEditar = () => useContext(EditarCtx);
