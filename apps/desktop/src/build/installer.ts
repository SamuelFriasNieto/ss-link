// Comprobaciones y textos del instalador (ADR 0016). Lo carga scripts/installer.mjs con Node: no puede importar nada.

/** La versión que se publica. Con `tag` (la etiqueta de git que lanzó la publicación), comprueba que coincide. */
export function releaseVersion(packageVersion: string, tag?: string): string {
  if (!/^\d+\.\d+\.\d+$/.test(packageVersion)) throw new Error(`La versión tiene que ser X.Y.Z, sin sufijos: ${packageVersion}`);
  if (tag !== undefined && tag !== `v${packageVersion}`) {
    throw new Error(`La etiqueta ${tag} no coincide con la versión ${packageVersion} de apps/desktop/package.json (sería v${packageVersion}).`);
  }
  return packageVersion;
}

/** Lo que nunca debe salir de este equipo: ROMs, partidas, BIOS, volcados de memoria y secretos. */
const FORBIDDEN = [/\.(nds|sav|sav\.bak|dsv|srm|ram)$/i, /(^|[\\/])(bios\w*|firmware)\.bin$/i, /(^|[\\/])\.env[^\\/]*$/i];

export const forbiddenFiles = (paths: readonly string[]): string[] => paths.filter((p) => FORBIDDEN.some((re) => re.test(p)));

/** Qué falla en el texto de la ventana de la app recién empaquetada; null si la interfaz ha cargado. */
export function interfaceProblem(text: string): string | null {
  if (text.includes('Cargar ROM')) return null;
  return text.trim() ? `la interfaz no ha cargado, y la ventana dice: ${text.trim().slice(0, 200)}` : 'la ventana sale vacía';
}

export function notices(o: { version: string; repoUrl: string; coreVersion: string }): string {
  return [
    `ss-link ${o.version}`,
    'Licencia: GNU GPL, versión 3 o posterior (ss-link-LICENSE.txt).',
    `Código fuente: ${o.repoUrl}/tree/v${o.version}`,
    '',
    'Esta app incluye:',
    '',
    `- melonDS DS ${o.coreVersion}, el núcleo del emulador. GNU GPL, versión 3 o posterior (melondsds-LICENSE.txt).`,
    `  Sin modificar. Código fuente: https://github.com/JesseTG/melonds-ds/tree/v${o.coreVersion}`,
    '- Koffi, de Niels Martignène. Licencia MIT (koffi-LICENSE.txt). https://koffi.dev/',
    '- React, de Meta. Licencia MIT (react-LICENSE.txt). https://react.dev/',
    '- Squirrel.Windows, que instala y actualiza la app. Licencia MIT (squirrel-LICENSE.txt). https://github.com/Squirrel/Squirrel.Windows',
    '- Electron y Chromium (electron-LICENSE.txt y chromium-LICENSES.html). https://www.electronjs.org/',
    '',
    'ss-link no incluye juegos ni BIOS, y no tiene relación con Nintendo ni con The Pokémon Company.',
    '',
  ].join('\r\n');
}

/** Lo que hace falta de la versión anterior para crear el paquete diferencial. */
export function previousFiles(files: readonly string[]): { list: string; full: string } {
  if (!files.includes('RELEASES')) throw new Error('En la carpeta de la versión anterior falta RELEASES.');
  const full = files.filter((f) => f.endsWith('-full.nupkg'));
  if (full.length !== 1) throw new Error(`En la carpeta de la versión anterior tiene que haber un solo paquete completo (hay ${full.length}).`);
  return { list: 'RELEASES', full: full[0] };
}
