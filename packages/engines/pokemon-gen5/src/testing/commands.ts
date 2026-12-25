// Lo que `tools/duo-battle` pide a un juego de Blanco y Negro en los casos a solas (`reparto` y `tope`): preparar el equipo,
// llevar al jugador ante un entrenador y mirar qué ha quedado en la partida. El equipo se cambia en la memoria, sin llamar al
// juego. Lo de los combates en pareja aún no está.
import { type CapabilityRegistry, type Emulator, type EngineMatch, isUnavailable, type Memory } from '@ss-link/core';
import { baseStats, decodePartyPk5, editPartyPk5, encodePartyPk5, MON_AT, moveName, type PartyMon, PK5_PARTY_SIZE, STORY } from '@ss-link/family-pokemon';
import { program } from '../game';
import { saveAt } from '../readers';
import { fieldOf, travelTo, versionOf } from './travel';

type Order = { op: string; [key: string]: unknown };

/** La experiencia de cada nivel en la curva de los de la prueba (Pidgeot y Feraligatr), que es la de los iniciales. */
export const expAt = (level: number) => (level < 2 ? 0 : Math.floor((6 * level ** 3) / 5) - 15 * level ** 2 + 100 * level - 140);
export function levelFor(exp: number): number {
  let level = 1;
  while (level < 100 && expAt(level + 1) <= exp) level++;
  return level;
}

const IV = 15;
const flat = (n: number) => ({ hp: n, atk: n, def: n, spa: n, spd: n, spe: n });
function statsAt(species: number, level: number): PartyMon['stats'] {
  const base = baseStats(species, 0, 5)!;
  const of = (n: number, more: number) => Math.floor(((2 * n + IV) * level) / 100) + more;
  return { hp: of(base.hp, level + 10), atk: of(base.atk, 5), def: of(base.def, 5), spa: of(base.spa, 5), spd: of(base.spd, 5), spe: of(base.spe, 5) };
}

const AERIAL_ACE = { id: 332, pp: 20 };
/** Ya no evolucionan, y su ataque acierta siempre. */
const [PIDGEOT, FERALIGATR] = [18, 160];
function testMon(species: number, pid: number, exp: number): Uint8Array {
  const level = levelFor(exp);
  const stats = statsAt(species, level);
  return withExp(encodePartyPk5({
    generation: 5, pid, species, level, nickname: 'PRUEBA', hp: stats.hp, maxHp: stats.hp, nature: 0, form: 0, egg: false, item: 0, ability: 1,
    moves: [AERIAL_ACE], stats, ivs: flat(IV), evs: flat(0),
  }), exp);
}

/** Cambia algo de un Pokémon ya cerrado. */
function edit(raw: Uint8Array, change: (data: DataView) => void): Uint8Array {
  const changed = editPartyPk5(raw, change);
  if (!changed) throw new Error('Un Pokémon del equipo no se puede leer');
  return changed;
}
/** Lo que `PartyMon` no lleva: su experiencia y de quién es. */
export function hidden(raw: Uint8Array): { exp: number; ot: number } {
  const found = { exp: 0, ot: 0 };
  edit(raw, (data) => Object.assign(found, { exp: data.getUint32(MON_AT.exp, true), ot: data.getUint32(MON_AT.trainerId, true) }));
  return found;
}
const withExp = (raw: Uint8Array, exp: number) => edit(raw, (data) => data.setUint32(MON_AT.exp, exp, true));

/** Con esa experiencia, su nivel, y las estadísticas y los PS que le tocan. */
export function grown(raw: Uint8Array, exp: number): Uint8Array {
  const mon = decodePartyPk5(raw)!;
  const level = levelFor(exp);
  const stats = statsAt(mon.species, level);
  return edit(raw, (data) => {
    data.setUint32(MON_AT.exp, exp, true);
    data.setUint8(MON_AT.level, level);
    data.setUint16(MON_AT.hp, stats.hp, true);
    data.setUint16(MON_AT.maxHp, stats.hp, true);
    [stats.atk, stats.def, stats.spe, stats.spa, stats.spd].forEach((n, i) => data.setUint16(MON_AT.stats + i * 2, n, true));
  });
}

const EGG = 1 << 30;
/** Los datos que cambian las pruebas, por el número que tienen en HG/SS y Platino (`MON_DATA_*`). */
export function setField(raw: Uint8Array, what: number, value: number): Uint8Array {
  return edit(raw, (data) => {
    const half = (at: number) => data.setUint16(at, value, true);
    switch (what) {
      case 6: return half(MON_AT.item);
      case 54: return half(MON_AT.moves);
      case 58: return data.setUint8(MON_AT.pp, value);
      case 76: return data.setUint32(MON_AT.ivs, (value ? data.getUint32(MON_AT.ivs, true) | EGG : data.getUint32(MON_AT.ivs, true) & ~EGG) >>> 0, true);
      case 163: return half(MON_AT.hp);
      case 165: return half(MON_AT.stats);
      case 167: return half(MON_AT.stats + 4);
      default: throw new Error(`No se sabe cambiar el dato ${what} en Blanco y Negro`);
    }
  });
}

/** El dinero, delante de las medallas. */
const MONEY = 0x21200;
const PARTY = { count: 4, mons: 8, max: 6 };

export function gameCommands(emu: Emulator & Memory, capabilities: CapabilityRegistry, match: EngineMatch) {
  const { gamePointer, ...version } = versionOf(match);
  const save = () => {
    const at = saveAt(emu.read('main')!, { gamePointer, ...version });
    if (at === null) throw new Error('No se encuentra la partida');
    return at;
  };
  const read = (address: number, length: number) => emu.read('main', { address, length })!.raw.slice();
  const count = () => read(save() + program.save.party + PARTY.count, 1)[0];
  const monAt = (slot: number) => save() + program.save.party + PARTY.mons + slot * PK5_PARTY_SIZE;
  const setCount = (n: number) => emu.write('main', save() + program.save.party, new Uint8Array(Uint32Array.of(PARTY.max, n).buffer));
  /** El equipo, cuando el juego no tiene a ninguno a medias. */
  const team = (): Uint8Array[] => {
    for (let tries = 0; tries < 120; tries++, emu.runFrame()) {
      const mons = Array.from({ length: count() }, (_, i) => read(monAt(i), PK5_PARTY_SIZE));
      if (mons.every((raw) => decodePartyPk5(raw))) return mons;
    }
    throw new Error('Un Pokémon del equipo no se puede leer');
  };
  const change = (slot: number, how: (raw: Uint8Array) => Uint8Array) => emu.write('main', monAt(slot), how(team()[slot]));
  const field = () => fieldOf(emu, gamePointer);
  const setBadges = (bits: number) => emu.write('main', save() + program.story.badges, Uint8Array.of(bits));

  const obey = (order: object): unknown => {
    const o = order as Order;
    const slot = (o.slot as number | undefined) ?? 0;
    switch (o.op) {
      case 'prepare': {
        // Con el reparto, todos al 40, con margen hasta el siguiente, y con las medallas para que obedezcan.
        const mons = o.sharing
          ? Array.from({ length: PARTY.max }, (_, i) => testMon(i % 2 ? FERALIGATR : PIDGEOT, 0x12000000 + i, expAt(40)))
          : [testMon(PIDGEOT, 0x12000000, 756), testMon(FERALIGATR, 0x12000001, 1985)];
        setCount(mons.length);
        mons.forEach((raw, i) => emu.write('main', monAt(i), raw));
        if (o.sharing) setBadges(255);
        return null;
      }
      case 'fill': {
        // El PID nuevo deja los bloques en el mismo orden: solo cambia el cifrado.
        const mons = team();
        for (let i = mons.length; i < PARTY.max; i++) emu.write('main', monAt(i), edit(mons[i % mons.length], (data) => data.setUint32(MON_AT.pid, 0x13000000 + i, true)));
        return setCount(PARTY.max);
      }
      case 'exp': return change(slot, (raw) => grown(raw, o.exp as number));
      case 'set': return change(slot, (raw) => setField(raw, o.what as number, o.value as number));
      case 'code': return {};
      case 'unbeat':
        for (const trainer of o.trainers as number[]) {
          const flag = program.story.trainerFlag + trainer;
          const at = save() + program.save.flags + (flag >> 3);
          emu.write('main', at, Uint8Array.of(read(at, 1)[0] & ~(1 << (flag & 7))));
        }
        return null;
      case 'travel': {
        const { map, x, y, facing } = o as unknown as { map: number; x: number; y: number; facing: number };
        if (!travelTo(emu, gamePointer, { map, x, y, facing })) throw new Error('El jugador no ha llegado al otro mapa');
        return null;
      }
      case 'where': {
        const now = field();
        return now && { map: now.map, x: now.player.x, z: now.player.z, busy: now.busy };
      }
      case 'save': {
        const story = capabilities.get(STORY);
        const run = isUnavailable(story) ? story : story.run();
        return {
          run: isUnavailable(run) ? run.reason : `${run.name} ${run.trainerId}`,
          money: new DataView(read(save() + MONEY, 4).buffer).getUint32(0, true),
          mons: team().map((raw) => {
            const [mon, { exp, ot }] = [decodePartyPk5(raw)!, hidden(raw)];
            return {
              pid: mon.pid, species: mon.species, level: mon.level, hp: mon.hp, maxHp: mon.maxHp, egg: mon.egg, exp,
              evs: Object.values(mon.evs).reduce((a, b) => a + b, 0), moves: mon.moves.map((m) => moveName(m.id)).join('/'), ot,
            };
          }),
        };
      }
      default: throw new Error(`«${o.op}» todavía no está hecho en las pruebas de Blanco y Negro`);
    }
  };
  return {
    obey,
    trace: () => {},
    status(): never {
      throw new Error('Los retos entre amigos todavía no están hechos en Blanco y Negro');
    },
  };
}
