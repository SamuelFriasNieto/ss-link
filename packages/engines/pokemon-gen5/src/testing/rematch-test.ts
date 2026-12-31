import type { Emulator, EngineMatch, Memory, RomReader } from '@ss-link/core';
import { program } from '../game';
import { LEADERS } from '../games/bw/rematch';
import { parseEvents } from '../items/events';
import { type Field, positionAddress, TILE } from '../overworld/field';
import { saveAt } from '../readers';
import { romStore } from '../rom-files';
import { openZones } from '../zones';
import { expAt } from './commands';
import { fieldOf, versionOf } from './travel';

/** Desde dónde se habla con alguien: la casilla de debajo, mirando hacia arriba. */
interface RematchPlace {
  trainer: number;
  map: number;
  x: number;
  y: number;
  height?: number;
  walk: 'UP' | 'DOWN' | 'LEFT' | 'RIGHT';
  hiddenBy?: number;
  flags?: readonly number[];
  variable?: readonly [id: number, value: number];
}

/** Dos que combaten juntos, en la Ruta 9. La variable da por vista la escena de su entrada, que mueve al jugador. */
const TWINS: RematchPlace = { trainer: 157, map: 348, x: 351, y: 174, walk: 'UP', variable: [0x40c6, 1] };
/** Los tres del primer gimnasio, una vez vencidos: el guion de su mapa los pone en otro sitio. */
const AFTER_WIN: Record<number, { x: number; y: number }> = { 11: { x: 10, y: 2 }, 12: { x: 12, y: 3 }, 13: { x: 14, y: 2 } };
/** En los eventos de un mapa, los personajes: lo que ocupa cada cartel y cada uno, y su altura. */
const [FIRST, SIGN, PERSON, HEIGHT] = [8, 0x14, 0x24, 0x20];

type Ask = (order: { op: string; [key: string]: unknown }) => unknown;

/** Lo que usa `tools/rematch`: dónde está cada uno y qué guarda la partida. */
export function rematchTest(match: EngineMatch) {
  const version = versionOf(match);
  const save = (emu: Memory) => {
    const at = saveAt(emu.read('main')!, version);
    if (at === null) throw new Error('No se encuentra la partida');
    return at;
  };
  return {
    twins: TWINS,
    trainerFlag: program.story.trainerFlag,
    /** Un equipo que gana a cualquiera, o que pierde. */
    strength(ask: Ask, strong: boolean) {
      for (const slot of [0, 1]) {
        if (strong) ask({ op: 'exp', slot, exp: expAt(90) });
        else ask({ op: 'set', slot, what: 163, value: slot ? 0 : 1 });
        for (const what of [165, 167]) ask({ op: 'set', slot, what, value: strong ? 900 : 1 });
      }
    },
    async leaders(rom: RomReader): Promise<RematchPlace[]> {
      const store = romStore(rom);
      const zones = await openZones(store);
      if (!zones) throw new Error('No se leen los mapas de la ROM');
      return Promise.all(
        LEADERS.filter((l) => !l.game || l.game === version.gameId).map(async ({ map, script, trainer, only }) => {
          const file = await store.file(program.archives.events, zones(map)!.events);
          const events = file && parseEvents(file);
          const i = events?.people.findIndex((p) => p.script === script) ?? -1;
          const at = AFTER_WIN[trainer] ?? events?.people[i]?.at;
          if (!file || !events || !at) throw new Error(`El líder ${trainer} no está en el mapa ${map}`);
          const height =
            new DataView(file.buffer, file.byteOffset, file.byteLength).getInt32(FIRST + events.signs.length * SIGN + i * PERSON + HEIGHT, true) / TILE;
          const { flag } = events.people[i];
          return { trainer, map, x: at.x, y: at.y + 1, height, walk: 'UP' as const, ...(flag ? { hiddenBy: flag } : {}), variable: only };
        }),
      );
    },
    /** Sube al jugador a la altura de quien tiene delante: el viaje puede dejarlo en otro piso. */
    sameFloor(emu: Emulator & Memory, place: RematchPlace) {
      const field: Field | null = fieldOf(emu, version.gamePointer);
      const other = field?.characters.find((c) => c.x === place.x && c.z === place.y - 1);
      if (!field || !other || other.position[1] === field.player.position[1]) return;
      emu.write('main', positionAddress(field.player) + 4, new Uint8Array(Int32Array.of(other.position[1]).buffer));
    },
    /** Todas las medallas: el equipo de prueba obedece y los líderes están vencidos. */
    allBadges: (emu: Emulator & Memory) => void emu.write('main', save(emu) + program.story.badges, Uint8Array.of(255)),
    /** Las variables y las marcas de la partida, para ver qué cambia. */
    story(emu: Memory): Uint8Array {
      const { at } = program.story.vars;
      return emu.read('main', { address: save(emu) + at, length: program.save.flags - at + (program.items.flags >> 3) })!.raw.slice();
    },
  };
}
