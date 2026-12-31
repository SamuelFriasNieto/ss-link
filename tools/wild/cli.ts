// Dónde salen unas especies en una ROM, por las tablas de todos los mapas (`WILD_ENCOUNTERS.all`, ADR 0060), para
// contrastarlo con pret. Sin especies, solo cuántos mapas tienen salvajes y cuántos no tienen nombre.
// Uso (desde la raíz): pnpm --filter @ss-link/tools wild -- <rom> [número de especie…]
import { identifyRom, isUnavailable, MEMORY, type Memory, PortRegistry, ROM, startSession, romBytes } from '@ss-link/core';
import { GAME_TEXT, speciesName, WILD_ENCOUNTERS } from '@ss-link/family-pokemon';
import { ndsSystem } from '@ss-link/system-nds';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { plugins } from '../../apps/desktop/src/plugins';

const [romArg, ...speciesArgs] = process.argv.slice(2).filter((a) => a !== '--');
if (!romArg) {
  console.error('Uso: pnpm --filter @ss-link/tools wild -- <rom> [número de especie…]');
  process.exit(1);
}
const romPath = resolve(process.env.INIT_CWD ?? process.cwd(), romArg);

async function main(): Promise<void> {
  const rom = new Uint8Array(readFileSync(romPath));
  const id = await identifyRom(romBytes(rom), romPath, plugins);
  if (!id?.match) throw new Error('Ningún motor reconoce la ROM');
  const ports = new PortRegistry();
  ports.set(ROM, { read: async (offset, length) => rom.slice(offset, offset + length) });
  // Sin emulador: el motor pide una memoria para ofrecer la capacidad, pero aquí no hay mapa en marcha.
  ports.set(MEMORY, { regions: () => ndsSystem.memoryMap, read: () => null, write: () => false } as unknown as Memory);
  const { capabilities } = startSession(id, { ...plugins, features: [] }, ports).ctx;
  const [wild, text] = [capabilities.get(WILD_ENCOUNTERS), capabilities.get(GAME_TEXT)];
  if (isUnavailable(wild)) throw new Error(wild.reason);
  const before = performance.now();
  const areas = await wild.all?.();
  if (!areas) throw new Error('No se pueden leer las tablas de la ROM');
  const place = async (map: number) => (isUnavailable(text) ? null : ((await text.place?.(map)) ?? null));
  const places = await Promise.all(areas.map((a) => place(a.mapId)));
  console.log(
    `${id.match.gameId}: ${areas.length} mapas con salvajes, ${places.filter((p) => !p).length} sin nombre (${Math.round(performance.now() - before)} ms)`,
  );
  for (const species of speciesArgs.map(Number)) {
    console.log(speciesName(species));
    areas.forEach((area, i) => {
      for (const { method, variant, period, mons } of area.groups) {
        const mon = mons.find((m) => m.species === species);
        if (mon)
          console.log(
            `  ${area.mapId} «${places[i] ?? '?'}» ${[method, variant, period].filter(Boolean).join(' · ')}: Nv. ${mon.min}–${mon.max}, ${mon.chance} %`,
          );
      }
    });
  }
}

main().then(
  () => process.exit(0),
  (err) => {
    console.error(err);
    process.exit(1);
  },
);
