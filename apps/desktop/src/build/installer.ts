// Comprobaciones y textos del instalador (ADR 0016). Lo carga scripts/installer.mjs con Node: no puede importar nada.

export function releaseVersion(version: string): string {
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error(`La versión tiene que ser X.Y.Z, sin sufijos: ${version}`);
  return version;
}

/** Lo que nunca debe salir de este equipo: ROMs, partidas, BIOS, volcados de memoria y secretos. */
const FORBIDDEN = [/\.(nds|3ds|gba|cci|cxi|cia|sav|sav\.bak|dsv|srm|ram)$/i, /(^|[\\/])(bios\w*|firmware)\.bin$/i, /(^|[\\/])\.env[^\\/]*$/i];

export const forbiddenFiles = (paths: readonly string[]): string[] => paths.filter((p) => FORBIDDEN.some((re) => re.test(p)));

/** El título de la portada (`home.start`) en cada idioma de la app: sale en el de Windows. También lo busca scripts/try-installer.ps1. */
const HOME_TITLES = ['Empieza a jugar', 'Start playing', 'Começar a jogar'];

/** Qué falla en el texto de la ventana de la app recién empaquetada; null si la interfaz ha cargado. */
export function interfaceProblem(text: string): string | null {
  if (HOME_TITLES.some((title) => text.includes(title))) return null;
  return text.trim() ? `la interfaz no ha cargado, y la ventana dice: ${text.trim().slice(0, 200)}` : 'la ventana sale vacía';
}

/** Qué falla en el `package.json` ya empaquetado, del que Electron saca `app.getVersion()`; null si dice la versión que se publica. */
export function versionProblem(packageJson: string, version: string): string | null {
  const packaged = (JSON.parse(packageJson) as { version?: string }).version;
  return packaged === version ? null : `dice que es la versión ${packaged ?? '(ninguna)'} y es la ${version}`;
}

/** Un núcleo que va dentro. `source`: si lleva cambios y dónde está su código; lo da `tools/core/pinned-core.mjs` (ADR 0032). */
export interface PackedCore {
  name: string;
  version: string;
  source: string;
  /** Su licencia, por su nombre: no todos llevan la misma (ADR 0080). */
  license: string;
  /** El archivo con su texto. */
  licenseFile: string;
}

/**
 * `described`: el commit del que sale la app, como lo da `git describe --always --exclude=* --abbrev=40 --dirty`. Sin él, sale de
 * la etiqueta de su versión, como la que se publica.
 */
export function notices(o: { version: string; repoUrl: string; described?: string | null; cores: readonly PackedCore[] }, platform = process.platform): string {
  // Allí no hay Squirrel.Windows, y sí MoltenVK, al lado del núcleo de 3DS. Con Electron van Squirrel.Mac, que está en el aviso de
  // Chromium, y las dos bibliotecas que usa, que no están (ADR 0081).
  const mac = platform === 'darwin';
  const [ref, dirty] = o.described?.trim().split('-') ?? [`v${o.version}`];
  return [
    `ss-link ${o.version}`,
    'Licencia: GNU GPL, versión 3 o posterior (ss-link-LICENSE.txt).',
    `Código fuente: ${o.repoUrl}/tree/${ref}${dirty ? ' (con cambios sin commit)' : ''}`,
    '',
    'Esta app incluye:',
    '',
    ...o.cores.flatMap((c) => [`- ${c.name} ${c.version}, un núcleo de emulador. ${c.license} (${c.licenseFile}).`, `  ${c.source}`]),
    '- Koffi, de Niels Martignène. Licencia MIT (koffi-LICENSE.txt). https://koffi.dev/',
    '- React, de Meta. Licencia MIT (react-LICENSE.txt). https://react.dev/',
    '- Figtree, la letra de la ventana, de The Figtree Project Authors. Licencia SIL OFL 1.1 (figtree-LICENSE.txt). https://github.com/erikdkennedy/figtree',
    mac
      ? '- MoltenVK, de The Brenwill Workshop, con el que dibuja el núcleo de 3DS. Licencia Apache 2.0 (MoltenVK-LICENSE.txt). https://github.com/KhronosGroup/MoltenVK'
      : '- Squirrel.Windows, que instala y actualiza la app. Licencia MIT (squirrel-LICENSE.txt). https://github.com/Squirrel/Squirrel.Windows',
    '- Electron y Chromium (electron-LICENSE.txt y chromium-LICENSES.html). https://www.electronjs.org/',
    ...(mac
      ? [
          '- Mantle y ReactiveObjC, de GitHub, que van con Electron. Licencia MIT (mantle-LICENSE.txt y reactiveobjc-LICENSE.txt). https://github.com/Mantle/Mantle y https://github.com/ReactiveCocoa/ReactiveObjC',
        ]
      : []),
    '',
    'ss-link no incluye juegos ni BIOS, y no tiene relación con Nintendo ni con The Pokémon Company.',
    '',
  ].join(mac ? '\n' : '\r\n');
}

/** Lo que hace falta de la versión anterior para crear el paquete diferencial. */
export function previousFiles(files: readonly string[]): { list: string; full: string } {
  if (!files.includes('RELEASES')) throw new Error('En la carpeta de la versión anterior falta RELEASES.');
  const full = files.filter((f) => f.endsWith('-full.nupkg'));
  if (full.length !== 1) throw new Error(`En la carpeta de la versión anterior tiene que haber un solo paquete completo (hay ${full.length}).`);
  return { list: 'RELEASES', full: full[0] };
}
