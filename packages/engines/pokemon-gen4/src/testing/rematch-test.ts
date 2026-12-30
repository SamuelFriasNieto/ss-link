import type { Emulator, EngineMatch, Memory, RomReader } from '@ss-link/core';
import { openNarc, romFiles } from '@ss-link/system-nds';
import { dataForMatch, game } from '../game';
import { parseEvents } from '../items/events';
import { watchField } from '../overworld/field-watch';
import { rematchData } from '../rematch/data';
import { flagsAt } from '../story/story';
import { mapHeaders } from '../text/places';
import { storyProgram } from './map';
import { testData } from './programs';

/** Desde dónde se habla con alguien: la casilla de debajo, mirando hacia arriba. */
export interface RematchPlace {
  trainer: number;
  map: number;
  x: number;
  y: number;
  /** Donde el viaje la pide, en casillas. */
  height?: number;
  walk: 'UP' | 'DOWN' | 'LEFT' | 'RIGHT';
  /** La marca que lo esconde, si tiene. */
  hiddenBy?: number;
  /** Las que su guion mira además de la medalla. */
  flags?: readonly number[];
  /** Lo mismo, una variable. */
  variable?: readonly [id: number, value: number];
}

const EVENTS_COLUMN = 16;
/** Datos de un Pokémon, con los números de HG/SS (`monField`). */
const MON = { level: 161, hp: 163, maxHp: 164, stats: [165, 166, 167, 168, 169] };
/** Dos hermanos que combaten juntos, uno al lado del otro. */
const TWINS: Record<string, RematchPlace> = {
  hgss: { trainer: 81, map: 41, x: 390, y: 212, walk: 'UP' },
  sinnoh: { trainer: 65, map: 362, x: 557, y: 610, walk: 'UP' },
};

/** Las variables que el propio juego cambia en cualquier combate, también en uno de los de siempre. */
const BATTLE_VARS: Record<string, number[]> = { hgss: [0x10, 0x13], pt: [0x4d], dp: [] };

/** Débora: ya vencida, y con lo que da después de la Guarida del Dragón. */
const AFTER_WIN: Record<number, readonly number[]> = { 35: [209, 234] };

/** Gardenia, en Diamante y Perla: solo vuelve a su sitio cuando ya la has encontrado por el gimnasio y vencido. */
const GYM_DONE: Record<string, Record<number, readonly [number, number]>> = { dp: { 315: [0x40ae, 4] } };

/** Lo que usa `tools/rematch`: dónde está cada uno y qué guarda la partida. */
export function rematchTest(match: EngineMatch) {
  const program = storyProgram(match);
  const data = rematchData(program);
  const { mapItems, maps } = dataForMatch(match);
  if (!data || !mapItems || !maps) throw new Error('Faltan los datos de la revancha de ' + match.label);
  const { program: name } = testData(match);
  const saveAt = (emu: Memory) => {
    const at = watchField(emu, 'main', program).read()?.at;
    const location = at === undefined ? null : emu.read('main', { address: at + program.field.location, length: 4 })?.u32(at + program.field.location);
    if (!location) throw new Error('No hay mapa en marcha');
    return location - program.saveLayout.location;
  };
  return {
    twins: TWINS[name === 'hgss' ? 'hgss' : 'sinnoh'],
    trainerFlag: program.trainerFlagBase,
    /** Un equipo que gana a cualquiera, o que pierde. */
    strength(ask: (order: { op: string; [key: string]: unknown }) => unknown, strong: boolean) {
      for (const slot of [0, 1]) {
        ask({ op: 'set', slot, what: MON.level, value: strong ? 100 : 5 });
        for (const what of MON.stats) ask({ op: 'set', slot, what, value: strong ? 900 : 1 });
        ask({ op: 'set', slot, what: MON.maxHp, value: strong ? 900 : 20 });
        ask({ op: 'set', slot, what: MON.hp, value: strong ? 900 : 1 - slot });
      }
    },
    /** Dónde está cada líder, según los eventos de su mapa. */
    async leaders(rom: RomReader): Promise<RematchPlace[]> {
      const file = (await romFiles(rom)).open(mapItems.events);
      const events = file && (await openNarc(file));
      const headers = await mapHeaders(rom, maps);
      if (!events || !headers) throw new Error('No se leen los mapas de la ROM');
      return Promise.all(
        data.leaders.map(async ([map, script, trainer]) => {
          const people = parseEvents((await events.file(headers.u16(map, EVENTS_COLUMN))) ?? new Uint8Array())?.people ?? [];
          const one = people.find((p) => p.script === script);
          if (!one) throw new Error(`El líder ${trainer} no está en el mapa ${map}`);
          return {
            trainer,
            map,
            x: one.x,
            y: one.y + 1,
            walk: 'UP' as const,
            ...(one.flag ? { hiddenBy: one.flag } : {}),
            flags: AFTER_WIN[trainer] ?? [],
            variable: GYM_DONE[name]?.[trainer],
          };
        }),
      );
    },
    /** Sube al jugador a la altura de quien tiene delante: en un gimnasio con pisos, el viaje lo deja en el de abajo. */
    sameFloor(emu: Emulator & Memory, place: RematchPlace) {
      const field = watchField(emu, 'main', program).read();
      const other = field?.characters.find((c) => c.x === place.x && c.z === place.y - 1);
      if (!field || !other || other.position[1] === field.player.position[1]) return;
      for (const offset of [game.object.x + 4, game.object.position + 4])
        emu.write('main', field.player.at + offset, emu.read('main', { address: other.at + offset, length: 4 })!.raw.slice());
    },
    /** Todas las medallas: el equipo de prueba obedece y los líderes están vencidos. */
    allBadges(emu: Emulator & Memory) {
      const at = saveAt(emu) + program.profile.at;
      for (const badge of program.badges) emu.write('main', at + badge, Uint8Array.of(255));
    },
    /** Las variables y las marcas de la partida, para ver qué cambia, menos `BATTLE_VARS`. */
    story(emu: Memory): Uint8Array {
      const { at, flags } = program.varsFlags;
      const length = flagsAt(program) - at + (flags >> 3);
      const bytes = emu.read('main', { address: saveAt(emu) + at, length })!.raw.slice();
      for (const v of BATTLE_VARS[name]) bytes.fill(0, v * 2, v * 2 + 2);
      return bytes;
    },
  };
}
