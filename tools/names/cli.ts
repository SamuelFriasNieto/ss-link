// Saca de una ROM los nombres de movimientos, habilidades y objetos (ADR 0042) y los compara con las listas de la app:
// cuántos hay, cuántos difieren (y los diez primeros) y cuántos huecos la app no nombra. Y el sitio de cada mapa (#135):
// cuántos de los 540 tienen nombre, y el de unos cuantos.
// Uso (desde la raíz): pnpm --filter @ss-link/tools names -- <rom>
import { gameText } from '@ss-link/engine-pokemon-hgss';
import { abilityName, itemName, moveName, type NameKind } from '@ss-link/family-pokemon';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { differences, unnamed } from './compare';

const from = process.env.INIT_CWD ?? process.cwd();
const [romPath] = process.argv.slice(2).filter((a) => a !== '--').map((a) => resolve(from, a));
if (!romPath) {
  console.error('Uso: pnpm --filter @ss-link/tools names -- <rom>');
  process.exit(1);
}

const LISTS: [NameKind, string, (id: number) => string | null][] = [
  ['move', 'movimientos', moveName],
  ['ability', 'habilidades', abilityName],
  ['item', 'objetos', itemName],
];

/** Unos mapas de las partidas de prueba (README) y la Liga. */
const SAMPLE_MAPS = [35, 60, 156, 300];

async function main(): Promise<number> {
  const rom = new Uint8Array(readFileSync(romPath));
  const text = gameText({ read: async (offset, length) => rom.slice(offset, offset + length) });
  let failures = 0;
  for (const [kind, label, app] of LISTS) {
    const names = await text.names(kind);
    if (!names) {
      console.log(`${label}: no se pueden leer`);
      failures++;
      continue;
    }
    const diff = differences(names, app);
    const gaps = unnamed(names, app);
    console.log(`${label}: ${names.length} nombres, ${diff.length} distintos, ${gaps.length} que la app no nombra`);
    for (const d of diff.slice(0, 10)) console.log(`  ${d.id} «${d.app ?? '(sin nombre)'}» → «${d.game}»`);
  }
  const named = (await Promise.all(Array.from({ length: 540 }, (_, map) => text.place!(map)))).filter((p) => p !== null);
  console.log(`sitios: ${named.length} de 540 mapas con nombre`);
  if (!named.length) failures++;
  for (const map of SAMPLE_MAPS) console.log(`  mapa ${map} → «${(await text.place!(map)) ?? '(sin nombre)'}»`);
  return failures;
}

main()
  .then((failures) => (process.exitCode = failures ? 1 : 0))
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  });
