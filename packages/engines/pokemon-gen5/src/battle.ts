// El combate en marcha (ADR 0024). El juego lleva dos copias de cada combatiente: la de quien decide el combate, que va por
// delante, y la de quien lo enseña. Se lee esta: es lo que se ve en la pantalla. De cada bando guarda sus Pokémon en el
// orden del campo (al salir uno, cambia su sitio con el que se va), y cada uno recuerda su puesto en el equipo.
// Comprobado en `IRAS` y en `IRBS` con un salvaje y con un entrenador de seis Pokémon que no saca en orden; en `IRAS`,
// además, en doble, triple y rotatorio; y en pareja, en los dos juegos, contra uno y contra dos entrenadores.
import { type MemoryView, type SessionContext, unavailable } from '@ss-link/core';
import { type BattleReader, type BattleSide, decodePartyPk5, decodeText5, type PartyMon, PK5_PARTY_SIZE } from '@ss-link/family-pokemon';
import { program } from './game';
import { follow, NO_MEMORY, saveAt } from './readers';
import type { GameVersion } from './versions';

/** El módulo del combate. `self`: la copia que se ve empieza por un puntero a él, que deja de cuadrar al acabar. */
const MODULE = { setup: 0x00, self: 0xc8, sides: 0xcc };
/** Los datos con los que empieza: la clase de rival, cuántos salen a la vez y el entrenador de cada bando. */
const SETUP = { kind: 0x00, rule: 0x04, trainers: 0x48 };
const TRAINER_NAME = 0x14;
/** Un texto del juego: cuántas letras lleva, y las letras. */
const TEXT = { length: 0x02, units: 0x08, max: 16 };
/** Un bando: seis punteros a sus Pokémon, en el orden del campo, y cuántos son. */
const SIDE = { size: 0x1c, count: 0x18, max: 6 };
/** Un combatiente. `source`: el puntero a sus datos completos. `slot`: su puesto, contando seis por bando. */
const FIGHTER = { source: 0x00, maxHp: 0x0e, hp: 0x10, level: 0x18, slot: 0x19, moves: 0x104 };
const MOVE = { size: 14, pp: 2, count: 4 };

const KINDS = ['wild', 'trainer'] as const;
/**
 * Cuántos hay en el campo de cada bando: individual, doble, triple y rotatorio. En el rotatorio los tres están a la vista,
 * y lucha el primero.
 */
const ON_FIELD = [1, 2, 3, 3];
/** Los bandos: tú, el rival, tu compañero y el segundo rival. */
const [PLAYER, FOE, ALLY, FOE2] = [0, 1, 2, 3];

const NO_BATTLE = 'No hay combate';

interface Fighter {
  slot: number;
  mon: PartyMon;
}

/** El Pokémon con lo que ha cambiado en el combate. `before`: el de la lectura anterior, por si el juego lo tiene a medio descifrar. */
function readFighter(view: MemoryView, at: number, before: (slot: number, pid: number) => PartyMon | undefined): Fighter | null {
  const source = follow(view, at + FIGHTER.source);
  const raw = source === null ? null : view.bytes(source, PK5_PARTY_SIZE);
  const [slot, level, hp, maxHp] = [view.u8(at + FIGHTER.slot), view.u8(at + FIGHTER.level), view.u16(at + FIGHTER.hp), view.u16(at + FIGHTER.maxHp)];
  if (!raw || slot === null || level === null || hp === null || !maxHp) return null;
  const mon = decodePartyPk5(raw) ?? before(slot, view.u32(source!)!);
  if (!mon) return null;
  const pps = new Map(Array.from({ length: MOVE.count }, (_, i) => {
    const move = at + FIGHTER.moves + i * MOVE.size;
    return [view.u16(move), view.u8(move + MOVE.pp)];
  }));
  // Un movimiento que no está es que ahora tiene otros (Transformación): los suyos se quedan como estaban.
  const moves = mon.moves.map(({ id, pp }) => ({ id, pp: pps.get(id) ?? pp }));
  return { slot, mon: { ...mon, level, hp, maxHp, stats: { ...mon.stats, hp: maxHp }, moves } };
}

/** Quién lleva ese bando, por su número. */
const trainerId = (view: MemoryView, setup: number, side: number): number => {
  const trainer = follow(view, setup + SETUP.trainers + side * 4);
  return (trainer === null ? 0 : view.u32(trainer)) ?? 0;
};

/** El nombre del entrenador de ese bando, o null si no se lee. */
function trainerName(view: MemoryView, setup: number, side: number): string | null {
  const trainer = follow(view, setup + SETUP.trainers + side * 4);
  const text = trainer === null ? null : follow(view, trainer + TRAINER_NAME);
  const length = text === null ? null : view.u16(text + TEXT.length);
  if (text === null || !length || length > TEXT.max) return null;
  const name = decodeText5(Uint16Array.from({ length }, (_, i) => view.u16(text + TEXT.units + i * 2) ?? 0)).trim();
  return name && !name.includes('?') ? name : null;
}

export function battleReader(ctx: Pick<SessionContext, 'memory'>, version: GameVersion): BattleReader {
  let before = new Map<number, PartyMon>();
  return {
    read() {
      const view = ctx.memory();
      if (!view) return unavailable(NO_MEMORY);
      const module = follow(view, version.battlePointer);
      const setup = module === null ? null : follow(view, module + MODULE.setup);
      const last = before;
      before = new Map();
      if (module === null || setup === null || view.u32(module + MODULE.self) !== module) return unavailable(NO_BATTLE);
      const [kind, onField] = [KINDS[view.u32(setup + SETUP.kind)!], ON_FIELD[view.u32(setup + SETUP.rule)!]];
      if (!kind || !onField) return unavailable('Esta clase de combate aún no se sabe leer');

      const sideAt = (side: number) => module + MODULE.sides + side * SIDE.size;
      const count = (side: number) => view.u8(sideAt(side) + SIDE.count) ?? 0;
      /** El bando entero, o null si no hay nadie o algo no cuadra. */
      const read = (side: number, partner: number): BattleSide | null => {
        if (count(side) < 1 || count(side) > SIDE.max) return null;
        const fighters: Fighter[] = [];
        for (let i = 0; i < count(side); i++) {
          const at = follow(view, sideAt(side) + i * 4);
          const fighter = at === null ? null : readFighter(view, at, (slot, pid) => (last.get(slot)?.pid === pid ? last.get(slot) : undefined));
          if (!fighter) return null;
          fighters.push(fighter);
          before.set(fighter.slot, fighter.mon);
        }
        const team = [...fighters].sort((a, b) => a.slot - b.slot);
        // Dos entrenadores en el mismo lado llevan uno cada uno.
        const out = fighters.slice(0, count(partner) > 0 ? 1 : onField).filter((f) => f.mon.hp > 0);
        return { trainer: kind === 'trainer' && side % 2 === FOE ? trainerName(view, setup, side) : null, mons: team.map((f) => f.mon), active: out.map((f) => team.indexOf(f)) };
      };
      // En pareja, los dos juegos tienen al retado en el primer puesto: el tuyo es el que lleva a los de tu partida.
      const save = saveAt(view, version);
      const own = new Set(save === null ? [] : Array.from({ length: SIDE.max }, (_, i) => view.u32(save + program.save.party + 8 + i * PK5_PARTY_SIZE)));
      const [first, mate] = [read(PLAYER, ALLY), count(ALLY) > 0 ? read(ALLY, PLAYER) : null];
      const player = mate?.mons.some((m) => own.has(m.pid)) && !first?.mons.some((m) => own.has(m.pid)) ? mate : first;
      const foes = [read(FOE, FOE2), ...(count(FOE2) > 0 ? [read(FOE2, FOE)] : [])].filter((foe) => foe !== null);
      if (!player || foes.length < (count(FOE2) > 0 ? 2 : 1)) return unavailable(NO_BATTLE);
      const [one, two] = foes;
      // El mismo entrenador en los dos lados: es uno, con su equipo repartido.
      const same = two && trainerId(view, setup, FOE) !== 0 && trainerId(view, setup, FOE) === trainerId(view, setup, FOE2);
      return { kind, player, foes: same ? [{ ...one, mons: [...one.mons, ...two.mons], active: [...one.active, ...two.active.map((i) => i + one.mons.length)] }] : foes, source: 'engine' };
    },
  };
}
