// Saca de una ROM los nombres de movimientos, habilidades y objetos (ADR 0042) y los compara con las listas de la app:
// cuántos hay, cuántos difieren (y los diez primeros) y cuántos huecos la app no nombra. Y el sitio de cada mapa (#135):
// cuántos mapas tienen nombre, y el de unos cuantos.
// Uso (desde la raíz): pnpm --filter @ss-link/tools names -- <rom>
import { identifyRom, isUnavailable, PortRegistry, ROM, startSession, romBytes } from '@ss-link/core';
import { plugins } from '../../apps/desktop/src/plugins';
import { GAME_TEXT, abilityName, generationOf, itemName, moveName, type NameKind } from '@ss-link/family-pokemon';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { testing } from '../engines';
import { exitCode } from '../game';
import { differences, unnamed } from './compare';

const from = process.env.INIT_CWD ?? process.cwd();
const [romPath] = process.argv
  .slice(2)
  .filter((a) => a !== '--')
  .map((a) => resolve(from, a));
if (!romPath) {
  console.error('Uso: pnpm --filter @ss-link/tools names -- <rom>');
  process.exit(1);
}

async function main(): Promise<number> {
  const rom = new Uint8Array(readFileSync(romPath));
  const id = await identifyRom(romBytes(rom), romPath, plugins);
  if (!id?.match) throw new Error('Ningún motor reconoce la ROM');
  const { maps, samples } = testing(id.match, 'mapSamples').mapSamples(id.match);
  const generation = generationOf(id.rom);
  const lists: [NameKind, string, (n: number) => string | null][] = [
    ['move', 'movimientos', moveName],
    ['ability', 'habilidades', abilityName],
    ['item', 'objetos', (n) => itemName(n, generation)],
  ];
  const ports = new PortRegistry();
  ports.set(ROM, { read: async (offset, length) => rom.slice(offset, offset + length) });
  const session = startSession(id, { ...plugins, features: [] }, ports);
  const text = session.ctx.capabilities.get(GAME_TEXT);
  if (isUnavailable(text)) throw new Error(text.reason);
  let failures = 0;
  for (const [kind, label, app] of lists) {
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
  const named = (await Promise.all(Array.from({ length: maps }, (_, map) => text.place!(map)))).filter((p) => p !== null);
  console.log(`sitios: ${named.length} de ${maps} mapas con nombre`);
  if (!named.length) failures++;
  for (const map of samples) console.log(`  mapa ${map} → «${(await text.place!(map)) ?? '(sin nombre)'}»`);
  return failures;
}

main()
  .then((failures) => (process.exitCode = failures ? 1 : 0))
  .catch((err) => {
    process.exitCode = exitCode(err);
  });
