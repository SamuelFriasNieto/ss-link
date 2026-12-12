/** Qué decir si falta el núcleo del emulador: quien juega con la app instalada no tiene el repositorio ni pnpm. */
export function missingCoreMessage(dll: string, { release }: { release: boolean }): string {
  return release
    ? `Falta el núcleo del emulador (${dll}). Puede que un antivirus lo haya apartado: vuelve a instalar ss-link.`
    : `No se encuentra el núcleo del emulador (${dll}). Ejecuta "pnpm fetch-core".`;
}
