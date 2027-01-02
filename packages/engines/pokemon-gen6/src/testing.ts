// Ayudas de tools/ (ADR 0003).
import type { Memory } from '@ss-link/core';
import { crc16, editPartyPk6 } from '@ss-link/family-pokemon';
import { GameCaller, largestFree, moduleSegment } from '@ss-link/system-3ds';
import { findDuoCode } from './duo-battle/functions';
import { boxAt, PLACES } from './duo-battle/program';
import { program, saveFile, streets, trashCans } from './game';
import { mapCharacters, wildPart } from './map-file';
import { MapCommands } from './overworld/commands';
import { type MapCharacter, readField, WAYS } from './overworld/field';
import { isOurs } from './overworld/overworld';
import { bytes, follow, type Game, modules, pokemon, readProgram, started, teamSlots } from './readers';
import { REPEATABLE } from './rematch/leaders';
import { BOSSES, type BossTable } from './story/bosses';
import { ORAS_BOSSES } from './story/oras';
import type { Given } from './story/save-diff';
import { texts } from './texts';
import { loadVersions } from './versions';
import { TABLES } from './wild/table';

/** Con las direcciones del programa que está en marcha. X e Y llevan las mismas. */
function gameOf(memory: Memory): Game {
  const games = loadVersions().map((version) => ({ memory, region: 'main', version, texts: texts.es }));
  return games.find((game) => started(game) !== 'other') ?? games[0];
}

/** Qué programa es el juego en marcha: el de X e Y o el de Rubí Omega y Zafiro Alfa. */
export const programInXY = (memory: Memory): 'xy' | 'oras' => gameOf(memory).version.programId;

/** Los amigos que hay ahora mismo en el mapa del juego, o null si no hay mapa. */
export const friendsInXY = (memory: Memory): MapCharacter[] | null => readField(gameOf(memory))?.characters.filter(isOurs) ?? null;

/** El trozo libre más grande de los dos montones de los que sale la ropa. Cero si no se pueden leer. */
export function outfitRoomXY(memory: Memory): { general: number; graphics: number } {
  const game = gameOf(memory);
  const { heaps, general, graphics } = program.dress;
  const free = (root: number, id: number) => largestFree(memory, game.region, root, id) ?? 0;
  const heap = follow(game, (readField(game)?.system ?? 0) + heaps.general);
  return { general: heap ? free(heap + general.from, general.id) : 0, graphics: free(program.map.heaps.root, graphics) };
}

/** Cambia a cada Pokémon del equipo en marcha. False si alguno no se puede. */
export function editTeamXY(memory: Memory, change: (mon: TeamMonEdit, slot: number) => void): boolean {
  const game = gameOf(memory);
  const { program } = game.version;
  const at = started(game);
  const team = typeof at === 'number' && follow(game, at + program.party);
  const slots = (team && teamSlots(game, team)) || [];
  return (
    slots.length > 0 &&
    slots.every((slot, i) => {
      const raw = pokemon(game, slot);
      const mon = follow(game, slot);
      if (!raw || !mon) return false;
      const { data, battle, dataSize } = program.pokemon;
      const edited = editPartyPk6(raw, (view) =>
        change(
          {
            level: (n) => view.setUint8(0xec, n),
            hurt: () => {
              view.setUint16(0xf0, 1, true);
              view.setUint32(0xe8, POISONED, true);
              for (let move = 0; move < 4; move++) view.setUint8(0x62 + move, 0);
            },
            faint: () => view.setUint16(0xf0, 0, true),
            egg: () => view.setUint32(0x74, view.getUint32(0x74, true) | (1 << 30), true),
            strong(move) {
              for (let stat = 0xf0; stat <= 0xfc; stat += 2) view.setUint16(stat, 999, true);
              view.setUint16(0x5a, move, true);
              view.setUint8(0x62, 10);
            },
            exp: () => view.getUint32(0x10, true),
            veteran(level = 60) {
              view.setUint32(0x10, level ** 3, true);
              view.setUint8(0xec, level);
            },
            pupil({ species, level, exp, moves }) {
              view.setUint16(0x08, species, true);
              view.setUint8(0xec, level);
              view.setUint32(0x10, exp, true);
              for (let i = 0; i < 4; i++) {
                view.setUint16(0x5a + i * 2, moves[i] ?? 0, true);
                view.setUint8(0x62 + i, moves[i] ? 10 : 0);
              }
            },
            owner: (id) => view.setUint32(0x0c, id, true),
            become(species, item) {
              view.setUint16(0x08, species, true);
              view.setUint16(0x0a, item, true);
            },
          },
          i,
        ),
      );
      return (
        edited !== null &&
        memory.write(game.region, follow(game, mon + data)!, edited.subarray(0, dataSize)) &&
        memory.write(game.region, follow(game, mon + battle)!, edited.subarray(dataSize))
      );
    })
  );
}
const POISONED = 8;
export interface TeamMonEdit {
  level(n: number): void;
  /** Con un PS, envenenado y sin PP. */
  hurt(): void;
  /** Debilitado. */
  faint(): void;
  /** Un huevo. */
  egg(): void;
  /** Con todo a 999, y ese movimiento el primero, con diez PP. */
  strong(move: number): void;
  /** Su experiencia. */
  exp(): number;
  /** De nivel 60 o el que se diga, con su experiencia: los rivales de las pruebas no le hacen subir, que rehace sus estadísticas. */
  veteran(level?: number): void;
  /** De esa especie, con ese nivel, esa experiencia y esos movimientos, para que suba en el combate. */
  pupil(as: { species: number; level: number; exp: number; moves: readonly number[] }): void;
  /** De ese entrenador: a uno sin medallas, los de otro no le obedecen. */
  owner(id: number): void;
  /** De otra especie, con ese objeto. */
  become(species: number, item: number): void;
}

/** Hasta `size` en el equipo en marcha: como el último, pero cada uno con su clave y su PID, para que se note si el juego o el motor cambian a uno por otro. False si no hay equipo. */
export function fillTeamXY(memory: Memory, size: number): boolean {
  const game = gameOf(memory);
  const { program } = game.version;
  const at = started(game);
  const team = typeof at === 'number' && follow(game, at + program.party);
  const slots = (team && teamSlots(game, team)) || [];
  const raw = slots.length ? pokemon(game, slots.at(-1)!) : null;
  if (!team || !raw) return false;
  const { data, battle, dataSize } = program.pokemon;
  // El juego tiene siempre los seis objetos, aunque no los use.
  for (let i = slots.length; i < size; i++) {
    const mon = follow(game, team + i * 4)!;
    const other = editPartyPk6(raw, (view) => {
      for (const at of [0, 0x18]) view.setUint32(at, (view.getUint32(at, true) + i * 0x0101_0101) >>> 0, true);
    });
    if (!other) return false;
    memory.write(game.region, follow(game, mon + data)!, other.subarray(0, dataSize));
    memory.write(game.region, follow(game, mon + battle)!, other.subarray(dataSize));
  }
  return memory.write(game.region, team + program.partyCount, Uint8Array.of(size));
}

/** En la zona cargada, que todos los encuentros sean hordas de cinco de esa especie y nivel. False si no tiene salvajes. */
export function onlyHordesXY(memory: Memory, species: number, level: number): boolean {
  const game = gameOf(memory);
  const { program } = game.version;
  const at = started(game);
  const zone = typeof at === 'number' && follow(game, at + program.zone.at);
  const file = zone && follow(game, zone + program.zone.file);
  const head = file && bytes(game, file, wildPart.header);
  const part = head ? wildPart.of(head) : null;
  const table = TABLES[game.version.programId];
  if (!file || part?.length !== table.size) return false;
  const [first, count] = [table.groups.find((g) => g.method === 'horde')!.from, 15];
  const hordes = Uint8Array.from({ length: count * 4 }, (_, i) => [species & 0xff, species >> 8, level, level][i % 4]);
  return (
    memory.write(game.region, file + part.from + table.hordeRate, Uint8Array.of(100)) &&
    memory.write(game.region, file + part.from + table.slots + first * 4, hordes)
  );
}

/** En el combate en marcha, el Repartir Exp. del juego. False si no lo hay. */
export function expShareItemXY(memory: Memory, on: boolean): boolean {
  const game = gameOf(memory);
  const { program } = game.version;
  const { module: name, context: at, setup } = program.battle;
  const module = modules(game).get(name);
  const data = module && moduleSegment(memory, game.region, module, 'data');
  const context = data && follow(game, data.address + at);
  const config = context && follow(game, context - setup);
  return !!config && memory.write(game.region, config + 0x8c, Uint8Array.of(Number(on)));
}

/** El dinero de la partida en marcha. Con `value`, pasa a ser ese. */
export function moneyXY(memory: Memory, value?: number): number {
  const game = gameOf(memory);
  const { program } = game.version;
  const at = started(game);
  const data = typeof at === 'number' && follow(game, at + program.gameData);
  const where = data && data + program.story.blocks.misc.memory + program.story.money;
  if (where && value !== undefined) memory.write(game.region, where, new Uint8Array(Uint32Array.of(value).buffer));
  const raw = where && bytes(game, where, 4);
  return raw ? new DataView(raw.slice().buffer).getUint32(0, true) : 0;
}

/** El primer objeto de la mochila pasa a ser otro. */
export function firstItemXY(memory: Memory, item: number): boolean {
  const game = gameOf(memory);
  const { program } = game.version;
  const at = started(game);
  const data = typeof at === 'number' && follow(game, at + program.gameData);
  const { blocks, pockets } = program.story;
  if (!data) return false;
  const slot = data + blocks.bag.memory + pockets.items.at;
  // Con la mochila vacía, sin una cantidad el objeto no sale.
  const some = bytes(game, slot + 2, 2)?.some((x) => x) || memory.write(game.region, slot + 2, Uint8Array.of(10, 0));
  return some && memory.write(game.region, slot, Uint8Array.of(item & 0xff, item >> 8));
}

/** Los pasos que le quedan a un Repelente. */
export function repelStepsXY(memory: Memory, steps: number): boolean {
  const game = gameOf(memory);
  const { program } = game.version;
  const at = started(game);
  const data = typeof at === 'number' && follow(game, at + program.gameData);
  return !!data && memory.write(game.region, data + program.repel, Uint8Array.of(steps));
}

/** Cambia el número de entrenador de la partida en marcha, y el de los suyos: dos copias de la misma pasan a ser de dos jugadores. */
export function trainerIdXY(memory: Memory, id: number): boolean {
  const game = gameOf(memory);
  const { program } = game.version;
  const at = started(game);
  const data = typeof at === 'number' && follow(game, at + program.gameData);
  return (
    !!data &&
    memory.write(game.region, data + program.story.blocks.trainer.memory + program.story.profile.trainerId, new Uint8Array(Uint32Array.of(id).buffer)) &&
    editTeamXY(memory, (mon) => mon.owner(id))
  );
}

/** El código de los combates está puesto en el juego y retendría el siguiente. */
export const duoReadyXY = (memory: Memory): boolean => bytes(gameOf(memory), boxAt('armed'), 1)?.[0] === 1;

/** En los datos del evento, sus opciones: un combate aéreo. */
const SKY = 1;

/**
 * Un combate contra entrenadores, como los que abre el guion de un mapa, sin tener que ir hasta ellos. Con el mapa libre y los
 * combates en pareja ya puestos en el juego: los datos van en su memoria. `end` es donde acaba el programa; `ally`, el
 * entrenador que pelea al lado del jugador; `sky`, un combate aéreo, en el que el juego solo deja entrar a los que vuelan.
 */
export async function challengeXY(
  memory: Memory,
  end: number,
  trainers: readonly number[],
  run: (frames: number) => Promise<void>,
  ally = 0,
  sky = false,
): Promise<boolean> {
  const game = gameOf(memory);
  const { loopSite: site, loopStep: to, gamePointer } = game.version;
  const code = findDuoCode(readProgram(game, end)!, game.version.programId);
  const manager = follow(game, gamePointer);
  if (!code || !manager) return false;
  const data = new Uint8Array(0x14);
  data[0] = ally ? 1 : 0;
  [ally, ...trainers].forEach((id, i) => new DataView(data.buffer).setUint16(2 + i * 2, id, true));
  if (sky) data[8] = SKY;
  memory.write(game.region, PLACES.event, data);
  const caller = new GameCaller(memory, game.region, { site, to, block: end });
  for (let i = 0; i < 60 && !caller.start({ func: code.trainerEvent, args: [manager, PLACES.event] }); i++) await run(1);
  for (let i = 0; i < 60 && caller.running(); i++) await run(1);
  return !!caller.result();
}

/** Para probar la revancha (ADR 0071): los líderes, y la marca de vencido, a la que se le suma el número del entrenador. */
export const rematchXY = {
  leaders: { xy: REPEATABLE.xy.leaders, oras: REPEATABLE.oras.leaders },
  trainerFlag: program.story.trainerFlag,
};

/**
 * En el juego en marcha de Rubí Omega y Zafiro Alfa, quien lleva las revanchas del PokéNav; lo primero, el puntero a un byte por
 * entrenador de su lista. `pending`: lo espera con una. El juego pide además alguna medalla.
 */
const CALLS = { at: 0x190, pending: 2 } as const;

/** El entrenador de esa fila de la lista del PokéNav espera al jugador con una revancha. False si no se puede. */
export function callRematchXY(memory: Memory, row: number): boolean {
  const game = gameOf(memory);
  const at = started(game);
  const calls = typeof at === 'number' && follow(game, at + CALLS.at);
  const list = calls && follow(game, calls);
  const now = list && bytes(game, list + row, 1);
  return !!now && memory.write(game.region, list + row, Uint8Array.of(now[0] | CALLS.pending));
}

/** En un personaje del mapa en marcha, el guion que abre. */
const SCRIPT = 0x18;

/** Quien abre el guion `from` en el mapa en marcha pasa a abrir `to`. False si no está. */
export function lendXY(memory: Memory, from: number, to: number): boolean {
  const game = gameOf(memory);
  const who = readField(game)?.characters.find((c) => !isOurs(c) && bytes(game, c.at + SCRIPT, 1)?.[0] === from);
  return !!who && memory.write(game.region, who.at + SCRIPT, Uint8Array.of(to & 0xff, to >> 8));
}

/** Pone delante del jugador, mirándole, a quien abre ese guion en el mapa en marcha, que no puede ir por raíles. `end` es donde acaba el programa. False si no está. */
export async function bringXY(memory: Memory, end: number, script: number, run: (frames: number) => Promise<void>): Promise<boolean> {
  const game = gameOf(memory);
  const { program } = game.version;
  const { loopSite: site, loopStep: to } = game.version;
  const at = started(game);
  const zone = typeof at === 'number' && follow(game, at + program.zone.at);
  const file = zone && follow(game, zone + program.zone.file);
  const [events, scripts] = [8, 12].map((part) => (file ? follow(game, file + part) : null));
  const raw = file && events && scripts && bytes(game, file + events, scripts - events);
  const person = raw && mapCharacters({ events: raw, scripts: raw, wild: raw })?.find((c) => c.script === script);
  const commands = MapCommands.find(game, { site, to, block: end });
  if (!person || !commands) return false;
  for (let i = 0; i < 60 && !commands.ready(); i++) await run(1);
  for (let i = 0; i < 60; i++) {
    const field = readField(game);
    const who = field?.characters.find((c) => c.id === person.id && !isOurs(c));
    const way = WAYS[field?.player.facing ?? 0];
    const facing = WAYS.findIndex(([dx, dz]) => dx === -way[0] && dz === -way[1]);
    const [x, height, z] = field?.player.position ?? [0, 0, 0];
    if (
      who &&
      commands.update([{ who, position: [x + way[0] * program.tile, height, z + way[1] * program.tile], facing, action: program.map.actions.stand }])
    ) {
      await run(30);
      return true;
    }
    await run(1);
  }
  return false;
}

/** En los datos del entrenador, el bit 0 dice que ya puede megaevolucionar (PKHeX, `MyStatus6`). */
const MEGA_UNLOCKED = 0x14a;

/** La partida en marcha ya puede megaevolucionar, como desde la Torre Maestra. */
export function allowMegaXY(memory: Memory): boolean {
  const game = gameOf(memory);
  const { program } = game.version;
  const run = started(game);
  const data = typeof run === 'number' && follow(game, run + program.gameData);
  const at = data && data + program.story.blocks.trainer.memory + MEGA_UNLOCKED;
  const now = at && bytes(game, at, 1);
  return !!now && memory.write(game.region, at, Uint8Array.of(now[0] | 1));
}

/** Los rivales del combate en marcha, a un PS. False si no lo hay. */
export function weakenFoesXY(memory: Memory): boolean {
  const game = gameOf(memory);
  const { program } = game.version;
  const { module: name, context: at, slots, perSide, mon } = program.battle;
  const module = modules(game).get(name);
  const data = module && moduleSegment(memory, game.region, module, 'data');
  const context = data && follow(game, data.address + at);
  if (!context) return false;
  let any = false;
  for (const group of [0, 1])
    for (let i = 0; i < program.partySize; i++) {
      const foe = follow(game, context + slots + perSide + (group * program.partySize + i) * 4);
      if (foe) any = memory.write(game.region, foe + mon.hp, Uint8Array.of(1, 0));
    }
  return any;
}

export { compareSaves, type SaveChange } from './story/save-diff';
export type { Given };
/** Los jefes de la historia, para saber qué deja y qué espera cada uno. */
export { BOSSES as bossesXY };
/** Los jefes de cada programa. */
export const bossesOf = { xy: BOSSES, oras: ORAS_BOSSES } as const;
/** Lo que esos jefes cambian en una partida de ese juego (`games`): lo de siempre y lo que es solo suyo. La memoria no dice cuál de los dos del programa es. */
export const changesIn = (gameId: string, bosses: readonly BossTable[]): Given[] => bosses.flatMap((b) => [b, b.editions?.[gameId] ?? {}]);

/** Lo que se le puede poner a la partida en marcha, para llevarla a un momento de la historia. */
export interface Moment {
  badges?: number[];
  set?: number[];
  clear?: number[];
  vars?: [number, number][];
  /** Objetos clave y MO. */
  items?: number[];
}
/** La partida en marcha, sin pasar por el motor: para ponerla en un momento de la historia y ver qué cambia el juego. */
export function progressXY(memory: Memory) {
  const game = gameOf(memory);
  const { program } = game.version;
  const { blocks, badges, flags, vars, pockets } = program.story;
  const at = started(game);
  const data = typeof at === 'number' && follow(game, at + program.gameData);
  if (!data) throw new Error('No hay una partida en marcha');
  const [misc, events] = [blocks.misc, blocks.events].map((b) => data + b.memory);
  const now = () => bytes(game, events, blocks.events.size)!;
  /** Las medallas, las variables y las marcas, para ver si cambian. */
  const all = () => Uint8Array.from([...bytes(game, misc + badges, 1)!, ...now()]);
  const setBit = (address: number, bit: number, on: boolean) => {
    const was = bytes(game, address, 1)![0];
    memory.write(game.region, address, Uint8Array.of(on ? was | (1 << bit) : was & ~(1 << bit)));
  };
  return {
    all,
    flag: (id: number) => (now()[flags + (id >> 3)] & (1 << (id & 7))) !== 0,
    variable: (id: number) => now()[2 * (id - vars.first)] | (now()[2 * (id - vars.first) + 1] << 8),
    put(moment: Moment) {
      for (const bit of moment.badges ?? []) setBit(misc + badges, bit, true);
      for (const [list, on] of [
        [moment.set, true],
        [moment.clear, false],
      ] as const)
        for (const f of list ?? []) setBit(events + flags + (f >> 3), f & 7, on);
      for (const [id, value] of moment.vars ?? []) memory.write(game.region, events + 2 * (id - vars.first), Uint8Array.of(value & 0xff, value >> 8));
      for (const item of moment.items ?? []) {
        const { at, slots } = item >= 328 && item <= 425 ? pockets.machines : pockets.key;
        const held = Array.from({ length: slots }, (_, i) => bytes(game, data + blocks.bag.memory + at + 4 * i, 2)!).map(([low, high]) => low | (high << 8));
        const free = held.indexOf(0);
        if (!held.includes(item) && free >= 0) memory.write(game.region, data + blocks.bag.memory + at + 4 * free, Uint8Array.of(item & 0xff, item >> 8, 1, 0));
      }
    },
  };
}

/** Las puertas y las casillas de un mapa, uno detrás de otro: a qué mapa y a qué puerta suya lleva; y qué guion corre, con qué valor de qué variable, y dónde. */
const EVENT_SIZE = 24;
const TILE = { script: 0, value: 2, variable: 4, x: 12, y: 14, width: 16, depth: 18, height: 20 } as const;
/** Dónde se busca lo que el juego usa de verdad: detrás del archivo del mapa, en la misma zona. */
const LIVE = { from: 0x9500, size: 0x18000 } as const;

/** El mapa en marcha, para probar sus escenas: el juego lleva una copia suya de las puertas y las casillas, y aquí se cambian. */
export function scenesXY(memory: Memory) {
  const game = gameOf(memory);
  const { program } = game.version;
  const live = (kind: 'doors' | 'tiles') => {
    const at = started(game);
    const zone = typeof at === 'number' ? follow(game, at + program.zone.at) : null;
    const file = zone && follow(game, zone + program.zone.file);
    const events = file && file + follow(game, file + 8)!;
    const head = events && bytes(game, events, 12);
    if (!zone || !events || !head) return null;
    const doors = events + 12 + head[4] * 0x14 + head[5] * 0x30;
    const [from, count] = kind === 'doors' ? [doors, head[6]] : [doors + head[6] * EVENT_SIZE, head[7]];
    const [size, room] = [count * EVENT_SIZE, bytes(game, zone + LIVE.from, LIVE.size)];
    const found = count && room ? Buffer.from(room).indexOf(bytes(game, from, size)!) : -1;
    const copy = Uint8Array.from(bytes(game, from, size) ?? []);
    return found < 0
      ? null
      : {
          count,
          view: new DataView(copy.buffer),
          // También en el archivo, para volver a encontrarla: se busca por lo que dice él.
          write: () => [from, zone + LIVE.from + found].every((to) => memory.write(game.region, to, copy)),
        };
  };
  return {
    busy: () => readField(game)?.busy ?? true,
    map: () => readField(game)?.map ?? null,
    /** Los números de los personajes que hay. */
    people: () => readField(game)?.characters.map((c) => c.id) ?? [],
    /** Todas las puertas del mapa llevan ahí. */
    doorsTo(map: number, door = 0): boolean {
      const doors = live('doors');
      for (let i = 0; doors && i < doors.count; i++) {
        doors.view.setUint16(i * EVENT_SIZE, map, true);
        doors.view.setUint16(i * EVENT_SIZE + 2, door, true);
      }
      return doors?.write() ?? false;
    },
    /** Las casillas de ese guion están ahora alrededor del jugador, con la condición de siempre. False si no hay ninguna. */
    bringTile(script: number): boolean {
      const [tiles, field] = [live('tiles'), readField(game)];
      let any = false;
      for (let i = 0; tiles && field && i < tiles.count; i++) {
        const at = (part: number) => i * EVENT_SIZE + part;
        const mine = tiles.view.getUint16(at(TILE.script), true) === script;
        any ||= mine;
        const [x, height, z] = field.player.position.map(Math.floor);
        const AROUND = 5;
        // Las demás, donde no se pisen.
        const place = mine
          ? [Math.max(0, Math.floor(x / program.tile) - AROUND), Math.max(0, Math.floor(z / program.tile) - AROUND), 2 * AROUND + 1, 2 * AROUND + 1, height]
          : [0, 0, 1, 1, 0];
        [TILE.x, TILE.y, TILE.width, TILE.depth, TILE.height].forEach((part, n) => tiles.view.setUint16(at(part), place[n], true));
      }
      return any && tiles!.write();
    },
  };
}

/** Para probar la reparación (ADR 0077): la calle del fallo que se conoce (#445) y el edificio en el que deja la partida. */
export const brokenStreet = { map: 64, building: streets[64]!.map };

/** Una copia de la partida que dice estar en esa calle. Solo sirve para repararla: el sitio exacto no se cambia. */
export function savedOnStreet(saved: Uint8Array): Uint8Array {
  const { place, table, entrySize } = saveFile;
  const out = Uint8Array.from(saved);
  const v = new DataView(out.buffer);
  for (const { map } of place.copies) v.setUint16(place.at + map, brokenStreet.map, true);
  v.setUint16(table + 4 + place.id * entrySize + 6, crc16(out.subarray(place.at, place.at + place.size)), true);
  return out;
}

const HOLE = { size: 16, count: 6, level: 8, upTo: 12 } as const;
/** Las listas de los cubos de basura en la memoria del juego, para compararlas con las copiadas en `trashCans`. */
export const trashLists = {
  address: loadVersions()[0].trashLists ?? 0,
  length: HOLE.size * HOLE.count * Object.values(trashCans.maps).flat().length,
  /** Las listas que no son iguales, por su número. */
  different(raw: Uint8Array): number[] {
    const v = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
    return Object.values(trashCans.maps)
      .flatMap((lists) => lists ?? [])
      .flatMap(({ list, mons }) => {
        const found = new Map<number, { species: number; min: number; max: number; chance: number }>();
        let before = 0;
        for (let i = 0; i < HOLE.count; i++) {
          const at = (list * HOLE.count + i) * HOLE.size;
          const [species, level, upTo] = [0, HOLE.level, HOLE.upTo].map((o) => v.getUint32(at + o, true));
          if (!species || upTo <= before) continue; // los de detrás del cien no salen nunca
          const seen = found.get(species) ?? { species, min: level, max: level, chance: 0 };
          found.set(species, { species, min: Math.min(seen.min, level), max: Math.max(seen.max, level), chance: seen.chance + upTo - before });
          before = upTo;
        }
        return JSON.stringify([...found.values()].sort((a, b) => b.chance - a.chance)) === JSON.stringify(mons) ? [] : [list];
      });
  },
};

const battle = { ausente: 'Faltan las órdenes para preparar combates en Pokémon X e Y' };
const map = { ausente: 'Falta preparar el mapa y sus personajes en Pokémon X e Y' };
const story = { ausente: 'Falta preparar partidas para probar la historia en Pokémon X e Y' };
const team = { ausente: 'El motor aún no puede modificar el equipo en Pokémon X e Y' };
const data = { ausente: 'Faltan los datos de prueba de Pokémon X e Y' };

export const testCommands = battle;
export const battleTeam = battle;
export const sharingTeam = battle;
export const rematchTest = { ausente: 'La revancha de Pokémon X e Y la comprueba rematch/xy.ts' };
export const commandProgram = battle;
export const allowTestTeam = team;
export const setTeam = team;
export const fillTeam = team;
export const tradeTest = { ausente: 'Pokémon X e Y aún no intercambian Pokémon' };
export const monField = team;
export const arriveAt = map;
export const createOverworld = map;
export const freeProbe = map;
export const friendsTest = map;
export const installInteraction = map;
export const mapChecks = map;
export const mapProgram = map;
export const mapSamples = map;
export const setRepel = map;
export const travel = map;
export const watchField = map;
export const savesTest = story;
export const storyTest = story;
export const storyProgram = story;
export const gameCommands = data;
export const dataForMatch = data;
export const isComplete = data;
export const testData = data;
export const iconTest = { ausente: 'Los iconos de Pokémon X e Y se comprueban con n3ds' };
