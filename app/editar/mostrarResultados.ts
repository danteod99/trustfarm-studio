// React conserva esta referencia al añadir más videos al mismo lote.
export function mostrarResultados(panel: HTMLDivElement | null) {
  panel?.scrollIntoView({ block: "start" });
}
