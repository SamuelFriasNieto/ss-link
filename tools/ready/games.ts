// Las ROMs y las partidas de este equipo. Cada partida de prueba es siempre la misma: la que se está jugando cambia cada
// día, y con ella el resultado (se acabó un Repelente, el protagonista está en otro mapa…).
import type { SystemPlugin } from '@ss-link/core';
import { n3dsSystem } from '@ss-link/system-3ds';
import { gbaSystem } from '@ss-link/system-gba';
import { closeSync, openSync, readdirSync, readSync } from 'node:fs';
import { join } from 'node:path';
import { romFile } from '../../apps/desktop/src/engine/rom-file';

const CODE = { at: 0x0c, length: 4 };
/** Cada ROM suele ir en su carpeta, dentro de la de descargas. */
const DEPTH = 2;

const entries = (dir: string) => {
  try {
    return readdirSync(dir, { withFileTypes: true });
  } catch {
    return []; // no existe, o no se puede leer
  }
};

function codeOf(path: string): string | null {
  const bytes = Buffer.alloc(CODE.length);
  const file = openSync(path, 'r');
  try {
    if (readSync(file, bytes, 0, CODE.length, CODE.at) !== CODE.length) return null;
  } finally {
    closeSync(file);
  }
  const code = bytes.toString('latin1');
  return /^[A-Z0-9]{4}$/.test(code) ? code : null;
}

/** El que lee su consola, o null si no es una ROM suya o está cifrada: con ella no se puede probar. */
const codeBy = (system: SystemPlugin, path: string) =>
  system.readHeader(romFile(path), 'es').then(
    (header) => header?.gameCode ?? null,
    () => null,
  );

/** Las ROMs de esas carpetas, por el código de su cabecera. */
export async function findRoms(dirs: readonly string[]): Promise<Map<string, string>> {
  const found = new Map<string, string>();
  const look = async (dir: string, depth: number) => {
    for (const entry of entries(dir)) {
      const path = join(dir, entry.name);
      if (entry.isDirectory() && depth > 1) await look(path, depth - 1);
      else if (entry.isFile() && /\.(nds|3ds|cci|gba)$/i.test(entry.name)) {
        const code = /\.nds$/i.test(entry.name) ? codeOf(path) : await codeBy(/\.gba$/i.test(entry.name) ? gbaSystem : n3dsSystem, path);
        if (code && !found.has(code)) found.set(code, path);
      }
    }
  };
  for (const dir of dirs) await look(dir, DEPTH);
  return found;
}

/** Las partidas fijas: `<código del juego>.sav`. */
export function findSaves(dir: string): Map<string, string> {
  return new Map(
    entries(dir)
      .filter((e) => e.isFile() && /^[A-Z0-9]{4}\.sav$/.test(e.name))
      .map((e) => [e.name.slice(0, CODE.length), join(dir, e.name)]),
  );
}
