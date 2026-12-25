// Datos de una versión nueva de un juego a partir de su ROM (skill /nuevo-juego).
// Uso: node tools/scaffold/version.mjs <motor> <ruta.nds> "<Nombre de la versión>"
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const LANGUAGES = { S: 'es', E: 'en', P: 'en', F: 'fr', D: 'de', I: 'it', K: 'ko', J: 'ja' };

/** Idioma según la letra de región del código del juego (la cuarta). */
export function languageOf(gameCode) {
  return LANGUAGES[gameCode[3]] ?? 'desconocido';
}

const slug = (s) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

/**
 * Esqueleto de `versions/<id>.json` para una ROM de DS: huella, código e idioma. Las direcciones quedan
 * vacías: el motor rechaza la versión hasta que se rellenen (ADR 0008), así que no se registra todavía.
 */
export async function versionFromRom(rom, label) {
  const gameCode = rom.length >= 0x10 ? String.fromCharCode(...rom.subarray(0x0c, 0x10)) : '';
  if (!/^[A-Z0-9]{4}$/.test(gameCode)) throw new Error('La ROM no tiene una cabecera de DS válida (código del juego en 0x0C–0x0F)');
  return {
    id: slug(label),
    label,
    sha1: createHash('sha1').update(rom).digest('hex'),
    gameCode,
    language: languageOf(gameCode),
    saveBlockPointer: '',
    saveBlock: { party: '', location: '' },
  };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const [engine, romPath, label] = process.argv.slice(2);
  if (!label) {
    console.error('Uso: node tools/scaffold/version.mjs <motor> <ruta.nds> "<Nombre de la versión>"');
    process.exit(1);
  }
  const root = fileURLToPath(new URL('../..', import.meta.url));
  const dir = join(root, 'packages/engines', engine, 'versions');
  if (!existsSync(dir)) throw new Error(`No existe el motor ${engine} (packages/engines/${engine}/versions)`);
  const version = await versionFromRom(new Uint8Array(readFileSync(romPath)), label);
  const file = join(dir, `${version.id}.json`);
  if (existsSync(file)) throw new Error(`Ya existe ${file}`);
  writeFileSync(file, `${JSON.stringify(version, null, 2)}\n`);
  console.log(`packages/engines/${engine}/versions/${version.id}.json`);
  console.log('Rellena las direcciones (docs/herramientas.md, "Cómo encontrar direcciones") y solo entonces regístrala en src/versions/index.ts.');
}
