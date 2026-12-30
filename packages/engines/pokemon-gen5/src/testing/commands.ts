// Lo que `tools/duo-battle` pide a un juego de Blanco y Negro: preparar el equipo,
// llevar al jugador ante un entrenador y mirar qué ha quedado en la partida. El equipo se cambia en la memoria, sin llamar al
// juego.
import { type CapabilityRegistry, type Emulator, type EngineMatch, isUnavailable, type Memory } from '@ss-link/core';
import {
  baseStats,
  decodePartyPk5,
  DUO_BATTLE,
  editPartyPk5,
  encodePartyPk5,
  MON_AT,
  moveName,
  type PartyMon,
  PK5_PARTY_SIZE,
  PLAYER_BATTLE,
  STORY,
} from '@ss-link/family-pokemon';
import { CodeFinder, fingerprint, GameCaller } from '@ss-link/system-nds';
import { blockAt } from '../duo-battle/duel';
import { FIXED } from '../duo-battle/functions';
import { boxAt, type Field, LOG_AT, LOG_ENTRY, LOG_MAX, ROW, ROW_SLOT } from '../duo-battle/program';
import { program } from '../game';
import { saveAt } from '../readers';
import { fieldOf, type Place, travelTo, versionOf } from './travel';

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
/** Los que evolucionan en los casos `subir` y `reparto-pareja`. */
const [CHIKORITA, TOTODILE] = [152, 158];
function testMon(species: number, pid: number, exp: number, moves = [AERIAL_ACE]): Uint8Array {
  const level = levelFor(exp);
  const stats = statsAt(species, level);
  return withExp(
    encodePartyPk5({
      generation: 5,
      pid,
      species,
      level,
      nickname: 'PRUEBA',
      hp: stats.hp,
      maxHp: stats.hp,
      nature: 0,
      form: 0,
      egg: false,
      item: 0,
      ability: 1,
      moves,
      stats,
      ivs: flat(IV),
      evs: flat(0),
    }),
    exp,
  );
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
      case 5:
        return half(MON_AT.species);
      case 6:
        return half(MON_AT.item);
      case 54:
      case 55:
      case 56:
      case 57:
        return data.setUint16(MON_AT.moves + (what - 54) * 2, value, true);
      case 58:
      case 59:
      case 60:
      case 61:
        return data.setUint8(MON_AT.pp + what - 58, value);
      case 76:
        return data.setUint32(MON_AT.ivs, (value ? data.getUint32(MON_AT.ivs, true) | EGG : data.getUint32(MON_AT.ivs, true) & ~EGG) >>> 0, true);
      case 163:
        return half(MON_AT.hp);
      case 164:
        return half(MON_AT.maxHp);
      case 165:
        return half(MON_AT.stats);
      case 167:
        return half(MON_AT.stats + 4);
      default:
        throw new Error(`No se sabe cambiar el dato ${what} en Blanco y Negro`);
    }
  });
}

/** Lo capturado y lo visto (`readers.ts`). */
const DEX_SIZE = 0x1ac;
/** El primer bolsillo de la mochila, donde van las Balls: objeto y cuántos, 4 bytes por hueco. */
const BALLS = 0x18400;
/** La primera caja: 30 Pokémon de 136 bytes. */
const BOX = { at: 0x400, count: 30, mon: 136 };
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

  const word = (at: number) => new DataView(read(at, 4).buffer).getUint32(0, true);
  const write = (at: number, value: number) => emu.write('main', at, new Uint8Array(Uint32Array.of(value).buffer));
  /** La preparación del combate en pareja, desde que se retiene hasta que acaba. */
  const setup = () => {
    const block = blockAt(word);
    const at = block === null ? 0 : word(block + boxAt('setup'));
    if (!at) throw new Error('No hay ningún combate esperando');
    return at;
  };
  const trainerAt = (side: number) => {
    const at = word(setup() + 0x48 + side * 4);
    return at ? word(at) : 0;
  };
  const flagAt = (id: number) => ({ at: save() + program.save.flags + (id >> 3), bit: 1 << (id & 7) });
  const flag = (id: number, value?: boolean) => {
    const { at, bit } = flagAt(id);
    const now = read(at, 1)[0];
    if (value !== undefined) emu.write('main', at, Uint8Array.of(value ? now | bit : now & ~bit));
    return now & bit ? 1 : 0;
  };
  const call = (func: number, args: number[]) => {
    const live = field();
    if (!live) throw new Error('No hay mapa en marcha');
    const caller = new GameCaller(emu, 'main', program.map);
    if (!caller.start(live.playerTask, { func, args })) throw new Error('El juego no admite ahora una llamada');
    for (let i = 0; i < 60 && caller.running(); i++) emu.runFrame(false);
    return caller.result();
  };

  const player = () => {
    const found = capabilities.get(PLAYER_BATTLE);
    if (isUnavailable(found)) throw new Error(found.reason);
    return found;
  };
  /** Lo del buzón del motor, si ya está puesto. */
  const box = (name: Field) => {
    const block = blockAt(word);
    return block === null ? 0 : word(block + boxAt(name));
  };
  /** Lo que el código ha apuntado en el combate: el puesto de quien gana, cuál de su equipo y cuántos puntos. */
  const gained = () => {
    const at = blockAt(word)! + LOG_AT;
    return Array.from({ length: Math.min(box('logged'), LOG_MAX) }, (_, i) => at + i * LOG_ENTRY).flatMap((entry) =>
      Array.from({ length: PARTY.max }, (_, row) => entry + 4 + row * ROW)
        .map((row) => [word(entry), read(row + ROW_SLOT, 1)[0] % PARTY.max, word(row)])
        .filter(([, , exp]) => exp > 0),
    );
  };

  const obey = (order: object): unknown => {
    const o = order as Order;
    const slot = (o.slot as number | undefined) ?? 0;
    switch (o.op) {
      case 'prepare': {
        // Con el reparto, todos al 40, con margen hasta el siguiente, y con las medallas para que obedezcan.
        const mons = o.sharing
          ? Array.from({ length: PARTY.max }, (_, i) => testMon(i % 2 ? FERALIGATR : PIDGEOT, 0x12000000 + i, expAt(40)))
          : [
              // Con los cuatro huecos llenos, para que lo que aprenda no le quepa.
              o.evolution
                ? testMon(CHIKORITA, 0x12000000, 756, [AERIAL_ACE, { id: 33, pp: 35 }, { id: 45, pp: 40 }, { id: 39, pp: 30 }])
                : testMon(PIDGEOT, 0x12000000, 756),
              testMon(TOTODILE, 0x12000001, 1985),
            ];
        // El de la partida puede acabarse camino del entrenador: su mensaje se come las pulsaciones y el combate no empieza.
        // Y con uno puesto, los salvajes no se pelean en pareja.
        emu.write('main', save() + program.save.repel, Uint8Array.of(o.wild ? 0 : 250));
        setCount(mons.length);
        mons.forEach((raw, i) => emu.write('main', monAt(i), raw));
        if (o.sharing) setBadges(255);
        return null;
      }
      case 'fill': {
        // El PID nuevo deja los bloques en el mismo orden: solo cambia el cifrado.
        const mons = team();
        for (let i = mons.length; i < PARTY.max; i++)
          emu.write(
            'main',
            monAt(i),
            edit(mons[i % mons.length], (data) => data.setUint32(MON_AT.pid, 0x13000000 + i, true)),
          );
        return setCount(PARTY.max);
      }
      case 'exp':
        return change(slot, (raw) => grown(raw, o.exp as number));
      case 'set':
        return change(slot, (raw) => setField(raw, o.what as number, o.value as number));
      case 'code':
        return {};
      /** Cómo va un reto entre jugadores. */
      case 'info':
        return { result: player().outcome(), phase: box('phase'), versus: box('versus'), gained: gained() };
      /** La Pokédex y lo que lleva cada uno, que un reto no puede cambiar. */
      case 'details':
        return { dex: [...read(save() + program.save.pokedex, DEX_SIZE)], items: team().map((raw) => decodePartyPk5(raw)!.item) };
      case 'balls':
        if (o.give !== undefined) emu.write('main', save() + BALLS, new Uint8Array(Uint16Array.of(o.give as number, 5).buffer));
        return [...read(save() + BALLS, 16)];
      /** La primera caja, Pokémon a Pokémon. */
      case 'parts':
        return Array.from({ length: BOX.count }, (_, i) => [...read(save() + BOX.at + i * BOX.mon, BOX.mon)]);
      case 'repel':
        return emu.write('main', save() + program.save.repel, Uint8Array.of(o.steps as number));
      case 'unbeat':
        for (const trainer of o.trainers as number[]) flag(program.story.trainerFlag + trainer, false);
        return null;
      case 'beaten':
        return (o.trainers as number[]).map((t) => flag(program.story.trainerFlag + t));
      // Sin medallas, uno de otro entrenador no obedece por encima del nivel 10.
      case 'badges':
        return setBadges(o.bits as number);
      case 'flag':
        return flag(o.id as number, o.value as boolean | undefined);
      case 'variable': {
        const { at, first } = program.story.vars;
        const variable = save() + at + ((o.id as number) - first) * 2;
        if (o.value !== undefined) emu.write('main', variable, new Uint8Array(Uint16Array.of(o.value as number).buffer));
        return new DataView(read(variable, 2).buffer).getUint16(0, true);
      }
      case 'rename': {
        // Otra ficha, para que se note si las partidas se mezclan. El juego lleva una copia, que es la que guarda.
        const { name, trainerId } = program.story.profile;
        const size = trainerId - name + 4;
        const was = Buffer.from(read(save() + name, size));
        const ram = Buffer.from(read(0x02000000, 0x400000));
        for (let i = ram.indexOf(was); i >= 0; i = ram.indexOf(was, i + 1)) {
          emu.write('main', 0x02000000 + i, Uint8Array.of(was[0] + 1));
          write(0x02000000 + i + size - 4, 123456);
        }
        return write(save() + program.save.money, o.money as number);
      }
      case 'repid': {
        const mons = team();
        return mons.forEach((raw, i) =>
          emu.write(
            'main',
            monAt(i),
            edit(raw, (data) => data.setUint32(MON_AT.pid, 0x14000000 + i, true)),
          ),
        );
      }
      case 'foes': {
        // Cambia de entrenador en el combate que espera: para perder a propósito. Con `second`, también el otro, si son dos.
        const load = new CodeFinder(emu.read('main', { address: 0x02004000, length: 0xa0000 })!).only(fingerprint(FIXED.loadTrainer));
        if (load === null) throw new Error('No encuentro la función que carga un entrenador');
        const [at, data] = [setup(), word(word(gamePointer) + program.data)];
        for (const [i, id] of [
          [1, o.trainer],
          [3, o.second],
        ] as [number, number | undefined][])
          if (id !== undefined && word(at + 0x48 + i * 4) !== 0) call(load, [at, data, i, at + 0x24 + i * 4, id, 4]);
        return null;
      }
      case 'opponents':
        // Contra uno solo, el tercer puesto lleva una copia de su equipo que no se usa.
        return [1, 3]
          .filter((side, i) => i === 0 || trainerAt(side) !== trainerAt(1))
          .flatMap((side) => {
            const party = word(setup() + 0x24 + side * 4);
            return Array.from({ length: Math.min(6, party ? word(party + PARTY.count) : 0) }, (_, i) => {
              const mon = decodePartyPk5(read(party + PARTY.mons + i * PK5_PARTY_SIZE, PK5_PARTY_SIZE))!;
              return [mon.species, mon.level, mon.moves[0]?.id];
            });
          });
      /** Si es el compañero que lucha desde su propio combate (ADR 0057): el que se une desde el mapa no tiene guion. */
      case 'scripted': {
        const block = blockAt(word)!;
        const { side } = capabilities.get(DUO_BATTLE) as unknown as { side: number };
        return side === 1 && word(word(block + boxAt('data')) + 0x14) !== 0 ? 1 : 0;
      }
      case 'friends':
        return (
          field()
            ?.characters.filter((c) => c.uid >= 232 && c.uid <= 238)
            .map((c) => ({ id: c.uid, x: c.x, z: c.z })) ?? null
        );
      /** El escenario y la música. */
      case 'intro':
        return Buffer.from(read(setup() + 8, 20)).toString('hex');
      case 'travel': {
        const { map, x, y, height, facing } = o as unknown as Place;
        if (!travelTo(emu, gamePointer, { map, x, y, height, facing })) throw new Error('El jugador no ha llegado al otro mapa');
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
          money: new DataView(read(save() + program.save.money, 4).buffer).getUint32(0, true),
          mons: team().map((raw) => {
            const [mon, { exp, ot }] = [decodePartyPk5(raw)!, hidden(raw)];
            return {
              pid: mon.pid,
              species: mon.species,
              level: mon.level,
              hp: mon.hp,
              maxHp: mon.maxHp,
              egg: mon.egg,
              exp,
              evs: Object.values(mon.evs).reduce((a, b) => a + b, 0),
              moves: mon.moves.map((m) => moveName(m.id)).join('/'),
              ot,
            };
          }),
        };
      }
      default:
        throw new Error(`«${o.op}» todavía no está hecho en las pruebas de Blanco y Negro`);
    }
  };
  return {
    obey,
    trace: () => {},
    status: () => player().status(),
  };
}
