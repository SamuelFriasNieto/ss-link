import { type CapabilityRegistry, type Emulator, isUnavailable, type Memory, type MemoryView } from '@ss-link/core';
import { decodePartyPk4, monOrigin, moveName, PARTY, DUO_BATTLE, PLAYER_BATTLE, STORY } from '@ss-link/family-pokemon';
import { CALLER_SIZE, CodeFinder, freeMemory, GameCaller } from '@ss-link/system-nds';
import { findBattlePointer } from '../battle';
import { findAlternative } from '../patterns';
import type { Game, StoryProgram, DuoProgram } from '../game';
import { repelSteps } from '../repel/repel';
import { flagsAt } from '../story/story';
import { findBattleCode, findPokedexGetter } from '../duo-battle/functions';
import { BLOCK_SIZE, BOX, BOX_AT, CALL, PARTY as TEAM } from '../duo-battle/program';
import { readField } from '../overworld/field';
import { findGameCode } from '../overworld/game-code';

export type TestOrder =
  | { op: 'prepare'; evolution: boolean; sharing?: boolean; wild?: boolean; solo?: boolean }
  | { op: 'record'; offset?: number }
  | { op: 'info' | 'details' }
  | { op: 'opponents' | 'where' | 'tasks' | 'save' | 'code' }
  | { op: 'travel'; map: number; x: number; y: number; height?: number; facing: number }
  | { op: 'unbeat' | 'beaten'; trainers: number[] }
  | { op: 'badges'; bits: number }
  | { op: 'rename'; money: number }
  | { op: 'exp'; exp: number; slot?: number }
  | { op: 'fill' | 'repid' }
  | { op: 'set'; slot: number; what: number; value: number }
  | { op: 'foes'; trainer: number; second?: number }
  | { op: 'intro' | 'captured' | 'catches' | 'scripted' }
  | { op: 'balls'; give?: number }
  /** Cuántos pasos le quedan al Repelente. */
  | { op: 'repel'; steps: number }
  /** Pone en marcha o para la cadena del Pokéradar, con una mata donde está el jugador. */
  | { op: 'radar'; on: boolean }
  | { op: 'flag'; id: number; value?: boolean }
  | { op: 'variable'; id: number; value?: number }
  | { op: 'context'; length: number }
  | { op: 'block' }
  /** Lo que hay en cada parte de la partida, en su orden (solo Platino, que tiene índice). Null si no lo tiene. */
  | { op: 'parts' }
  | { op: 'pid'; pid: number }
  | { op: 'friends' };

import { battleTeam, setTeam, sharingTeam } from './team';
import { travel } from './map';

/** `GameStats_GetCapped(récords, cuál)`. En Diamante los récords no van cifrados, y es más corta. */
const STAT_CAPPED = [
  { print: 'b5f8 1c0f 1c05 1c38 .... .... 1c04 1c28 1c39 .... .... 1c28 1c39 .... .... 1c06', reads: null },
  { print: 'b570 1c0e 1c05 1c30 .... .... 1c04 1c28 1c31 .... .... 42a0 d800', reads: null },
];

/** Los pasos que le quedan al Repelente; 0 lo quita. */
export function setRepel(
  memory: Pick<Memory, 'read' | 'write'>,
  block: number,
  { repel, wildSpecial }: Pick<CommandProgram, 'repel' | 'wildSpecial'>,
  steps: number,
) {
  if (!repel) throw new Error('No se sabe dónde lleva este juego el Repelente');
  const at = repelSteps({ repel, wildSpecial }, block, (address, length) => memory.read('main', { address, length })?.bytes(address, length) ?? null);
  if (at === null || !memory.write('main', at, Uint8Array.of(steps))) throw new Error('No se pudo cambiar el Repelente');
}

// En reparto y en la prueba de BATTLE el equipo de prueba obedece con las ocho medallas.
export function allowTestTeam(memory: Pick<Memory, 'write'>, block: number, { profile, badges }: Pick<StoryProgram, 'profile' | 'badges'>) {
  if (!memory.write('main', block + profile.at + badges[0], Uint8Array.of(255))) throw new Error('No se pudieron preparar las medallas');
}

/** Lo que hace falta de un programa. Lo de los salvajes en pareja y los retos puede faltar: sus órdenes fallan. */
export type CommandProgram = StoryProgram &
  DuoProgram &
  Pick<Game, 'battleContext' | 'battlerData'> & {
    /** El primero de los récords de combates por conexión: los hechos, y detrás los ganados, los perdidos y los empates. */
    linkRecord?: number;
  };

/**
 * Un dato de un Pokémon (`MON_DATA_*` de HG/SS y Platino) con el número de su programa: en Diamante falta uno por la mitad, y
 * los de detrás, como los PS o el ataque, van corridos.
 */
export function monField({ monData }: { monData: { hp: number } }, what: number): number {
  const [AFTER, HP] = [116, 163];
  return what < AFTER ? what : what + monData.hp - HP;
}

export function testCommands(emu: Emulator & Memory, capabilities: CapabilityRegistry, program: CommandProgram) {
  const at = { party: program.saveLayout.party, profile: program.profile.at, vars: program.varsFlags.at, flags: flagsAt(program) };
  const party = capabilities.get(PARTY);
  const story = capabilities.get(STORY);
  const player = capabilities.get(PLAYER_BATTLE);
  const duel = capabilities.get(DUO_BATTLE);
  if (isUnavailable(party) || isUnavailable(story)) throw new Error('Faltan el equipo o la historia');
  // OverlayManager de Battle_Run. Args apunta al setup, proc_state lo precede.
  let manager = 0;
  let stats = 0;
  let marks = 0;
  const states = new Set<number>();
  const word = (address: number) => emu.read('main', { address, length: 4 })?.u32(address) ?? 0;
  let mailbox = 0;
  const trace = (ticks: number) => {
    const setup = word(mailbox + BOX.setup * 4);
    if (!setup || !word(mailbox + BOX.active * 4)) return;
    if (!stats) stats = word(setup + 0x144);
    if (!manager && ticks % 8 === 0) {
      const v = view();
      manager = pidAt(v, setup).find((a) => v.u32(a - 12) === program.battleOverlay && (v.u32(a - 4) ?? 99) < 16) ?? 0;
    }
    if (manager && word(manager) === setup) {
      const state = word(manager - 4);
      states.add(state);
      if (state === 13) marks |= word(setup + program.setup.levelUps);
    }
  };
  const view = (): MemoryView => emu.read('main')!;
  /** Dónde guarda el juego el puntero al combate, si ya se ha encontrado (`context`). */
  let battlePointer: number | null = null;
  let fieldPointer = 0;
  const beatenFlag = (trainer: number) => program.trainerFlagBase + trainer;
  const field = () => {
    fieldPointer ||= findGameCode(view())?.fieldPointer ?? 0;
    const f = fieldPointer ? readField(emu, 'main', fieldPointer, program) : 'none';
    return typeof f === 'string' ? null : f;
  };
  let known: ReturnType<typeof findBattleCode> | null = null;
  /** Hay que pedirlo antes de que el motor cambie las funciones del juego. */
  const battleCode = () => {
    if (known && !('missing' in known)) return known;
    const found = findBattleCode(emu.read('main', { address: 0x02000000, length: 0x110000 })!);
    if ('missing' in found) throw new Error(`Faltan funciones: ${found.missing.join(', ')}`);
    return (known = found);
  };
  const caller = new GameCaller(emu, 'main', program);
  /** Pide al juego que ejecute una función y espera. */
  const call = (func: number, args: number[]) => {
    const f = field();
    if (!f || !caller.start(f.playerTask, { func, args })) throw new Error('El juego no admite ahora una llamada');
    for (let i = 0; i < 60 && caller.running(); i++) emu.runFrame();
  };

  /** Lo mismo con el mapa ocupado por un combate que espera: por el buzón del motor, que sigue vivo. */
  const callHeld = (func: number, args: number[]) => {
    const box = ((freeMemory((a) => view().u32(a), program)!.to - CALLER_SIZE - BLOCK_SIZE) & ~0xf) + BOX_AT;
    const put = (field: number, ...values: number[]) => emu.write('main', box + field * 4, new Uint8Array(Uint32Array.from(values).buffer));
    put(BOX.func, func | 1, ...Array.from({ length: 7 }, (_, i) => args[i] ?? 0));
    put(BOX.ifAddress, 0, 0);
    put(BOX.call, CALL.asked);
    for (let i = 0; i < 60 && view().u32(box + BOX.call * 4) !== CALL.done; i++) emu.runFrame();
  };

  const monAt = (slot: number) => saveBlock() + at.party + 8 + slot * 236;
  const setMon = (slot: number, what: number, value: number) => {
    const free = view().u32(program.freeFrom)!;
    emu.write('main', free + 0x100, new Uint8Array(Uint32Array.of(value).buffer));
    call(battleCode().fn.setMon, [monAt(slot), what, free + 0x100]);
    emu.runFrame();
    emu.runFrame();
  };
  /** El mismo Pokémon con otro PID que deja sus datos en el mismo orden: solo cambia el cifrado de la zona de combate. */
  const otherPid = (mon: Uint8Array, n: number): Uint8Array => {
    const out = mon.slice();
    const dv = new DataView(out.buffer);
    const pid = dv.getUint32(0, true);
    const other = (pid ^ (n << 24)) >>> 0;
    for (let [i, a, b] = [136, pid, other]; i < out.length; i += 2) {
      [a, b] = [a, b].map((s) => (Math.imul(s, 0x41c64e6d) + 0x6073) >>> 0);
      dv.setUint16(i, dv.getUint16(i, true) ^ (a >>> 16) ^ (b >>> 16), true);
    }
    dv.setUint32(0, other, true);
    return out;
  };
  /** El bloque de la partida: donde está el equipo que lee el motor, menos su distancia, si un puntero fijo lo señala. */
  const saveBlock = (): number => {
    const mons = party.read();
    if (isUnavailable(mons)) throw new Error(mons.reason);
    const v = view();
    const found = pidAt(v, mons.mons[0].pid).find(
      (a) => v.u32(a - 8) === 6 && v.u32(a - 4)! >= mons.mons.length && v.u32(a - 4)! <= 6 && isPointed(v, a - 8 - at.party),
    );
    if (found === undefined) throw new Error('No encuentro el bloque de la partida');
    return found - 8 - at.party;
  };
  const pidAt = (v: MemoryView, pid: number) => {
    const words = new Uint32Array(v.raw.slice().buffer);
    const out: number[] = [];
    for (let i = words.indexOf(pid); i >= 0; i = words.indexOf(pid, i + 1)) out.push(0x02000000 + i * 4);
    return out;
  };
  const isPointed = (v: MemoryView, address: number) => new Uint32Array(v.raw.slice(0x110000, 0x1e0000).buffer).includes(address);
  const heldSetup = () => {
    const v = view();
    const task = v.u32(field()!.at + 0x10)!;
    return v.u32(v.u32(task + 12)! + 0x10)!;
  };

  const status = () => {
    battleCode();
    if (isUnavailable(player)) throw new Error(player.reason);
    const status = player.status();
    mailbox = ((freeMemory((a) => view().u32(a), program)!.to - CALLER_SIZE - BLOCK_SIZE) & ~15) + BOX_AT;
    return status;
  };
  const duo = () => (freeMemory((a) => view().u32(a), program)!.to - CALLER_SIZE - BLOCK_SIZE) & ~0xf;
  const bytes = (address: number, length: number) => [...(emu.read('main', { address, length })?.raw ?? [])];
  const obey = (o: TestOrder): unknown => {
    switch (o.op) {
      case 'prepare': {
        const team = o.sharing
          ? sharingTeam()
          : battleTeam(o.evolution, o.solo).map((mon, i) => ({
              ...mon,
              exp: i ? 1985 : o.evolution ? 3119 : 756,
            }));
        setTeam(emu, team, program.saveLayout);
        // El de la partida puede acabarse camino del entrenador: su mensaje se come las pulsaciones y el combate no empieza.
        setRepel(emu, saveBlock(), program, o.wild ? 0 : 250);
        if (o.sharing || o.solo) allowTestTeam(emu, saveBlock(), program);
        const owner = word(saveBlock() + at.profile + 16);
        const language = view().u8(saveBlock() + at.profile + program.profile.language)!;
        for (const slot of team.keys()) {
          setMon(slot, 7, owner);
          setMon(slot, 12, language); // MON_DATA_LANGUAGE: uno de otro idioma gana más experiencia al cambiar de dueño
          setMon(slot, 8, team[slot].exp);
          call(battleCode().fn.calcStats, [monAt(slot)]);
        }
        return;
      }
      case 'record': {
        const get = findAlternative(new CodeFinder(view()), STAT_CAPPED)?.at;
        if (!get) throw new Error('No se encuentra GameStats_GetCapped');
        const base = saveBlock();
        const address = o.offset === undefined ? stats : base + o.offset;
        if (!mailbox || address <= base || address >= base + 0x10000) throw new Error('No se encuentra el récord');
        const { linkRecord } = program;
        if (linkRecord === undefined) throw new Error('No se sabe dónde lleva este juego los combates entre jugadores');
        const values = Array.from({ length: 4 }, (_, i) => linkRecord + i).map((index) => {
          callHeld(get, [address, index]);
          return word(mailbox + BOX.returned * 4);
        });
        return { offset: address - base, values };
      }
      case 'details': {
        const get = findPokedexGetter(view(), battleCode().fn.fillLinkSetup);
        const f = field();
        if (!get || !f) throw new Error('No se encuentra la Pokédex');
        callHeld(get, [word(f.at + 0x0c)]);
        const dex = word(mailbox + BOX.returned * 4);
        const flags = [...view().bytes(dex + 4, 128)!];
        const mons = [0, 1].map((i) => {
          const at = monAt(i);
          callHeld(battleCode().fn.getMon, [at, monField(program, 160), 0]);
          const status = word(mailbox + BOX.returned * 4);
          const mon = decodePartyPk4(view().bytes(at, TEAM.mon)!)!;
          return { status, item: mon.item, moves: mon.moves };
        });
        return { flags, mons };
      }
      case 'info': {
        const battle = word(word(battleCode().commandsPointer) + 8);
        const parties = [0, 1, 2, 3].map((i) => word(word(battle + 0x68 + 4 * i) + TEAM.count));
        return {
          states: [...states],
          result: isUnavailable(player) ? null : player.outcome(),
          server: word(battle + program.battleServer) & 255,
          parties,
          marks,
          levels: word(mailbox + BOX.levelUps * 4),
        };
      }
      case 'friends': {
        const f = field();
        return f && f.characters.filter((c) => c.id >= 232 && c.id <= 245).map((c) => ({ id: c.id, x: c.x, z: c.z }));
      }
      case 'where': {
        const f = field();
        return f && { map: f.map, x: f.location.x, z: f.location.z, busy: f.busy };
      }
      case 'travel':
        return travel(emu, program, o);
      case 'unbeat': {
        // La bandera de entrenador vencido (1360 + número), en la copia en memoria.
        const block = saveBlock();
        for (const t of o.trainers) {
          const a = block + at.flags + (beatenFlag(t) >> 3);
          emu.write('main', a, Uint8Array.of(view().u8(a)! & ~(1 << (beatenFlag(t) & 7))));
        }
        return null;
      }
      case 'beaten': {
        const block = saveBlock();
        return o.trainers.map((t) => (view().u8(block + at.flags + (beatenFlag(t) >> 3))! >> (beatenFlag(t) & 7)) & 1);
      }
      case 'rename': {
        // Otra ficha, para que se note si las partidas se mezclan.
        const profile = saveBlock() + at.profile;
        const name = view().u16(profile)!;
        emu.write('main', profile, new Uint8Array(Uint16Array.of(name + 1).buffer));
        emu.write('main', profile + 16, new Uint8Array(Uint32Array.of(123456, o.money).buffer));
        return null;
      }
      case 'opponents': {
        const box = ((freeMemory((a) => view().u32(a), program)!.to - CALLER_SIZE - BLOCK_SIZE) & ~0xf) + BOX_AT;
        const setup = view().u32(box + BOX.setup * 4)!;
        return [1, 3].flatMap((side) => {
          const party = view().u32(setup + program.setup.parties + side * 4)!;
          // Hasta seis: a solas, un jefe en Harder los lleva todos en su lado.
          return Array.from({ length: Math.min(6, view().u32(party + TEAM.count)!) }, (_, i) => {
            const raw = emu.read('main', { address: party + TEAM.mons + i * TEAM.mon, length: TEAM.mon })!.raw.slice();
            const mon = decodePartyPk4(raw)!;
            return [mon.species, mon.level, monOrigin(raw)?.moves[0]];
          });
        });
      }
      case 'foes': {
        // Cambia de entrenador en el combate que espera: para perder a propósito. Con `second`, también el del otro lado.
        const { fn } = battleCode();
        const setup = heldSetup();
        emu.write('main', setup + program.setup.trainerIds + 4, new Uint8Array(Uint32Array.of(o.trainer).buffer));
        if (o.second !== undefined) emu.write('main', setup + program.setup.trainerIds + 12, new Uint8Array(Uint32Array.of(o.second).buffer));
        return callHeld(fn.loadTrainers, [setup, view().u32(field()!.at + 12)!, 11]);
      }
      case 'tasks': {
        // Qué está haciendo el juego, para cuando se queda parado: las tareas del mapa, cada una con su paso.
        field();
        const v = view();
        const at = v.u32(fieldPointer)!;
        const chain: string[] = [];
        for (let t = v.u32(at + 0x10)!; t && chain.length < 8; t = v.u32(t)!) chain.push(`${v.u32(t + 4)!.toString(16)}:${v.u32(t + 8)}`);
        return `${chain.join(' < ') || 'ninguna'}; mapa ${v.u32(at + 0x6c) ? 'en marcha' : 'parado'}; ${isUnavailable(duel) ? duel.reason : duel.phase()}`;
      }
      case 'exp': {
        // Con las funciones del juego, como las llama el motor. El valor va en un sitio que nadie usa.
        setMon(o.slot ?? 0, 8, o.exp);
        return call(battleCode().fn.calcStats, [monAt(o.slot ?? 0)]);
      }
      case 'set':
        return setMon(o.slot, monField(program, o.what), o.value);
      case 'repid': {
        // Otros PID para todo el equipo, para que las dos partidas no compartan ninguno. Con todos legibles: uno que el juego
        // tenga a medio descifrar se estropearía.
        const count = view().u32(monAt(0) - 4)!;
        const readable = () => Array.from({ length: count }, (_, i) => monOrigin(view().bytes(monAt(i), 236)!)).every(Boolean);
        for (let i = 0; !readable(); i++) {
          if (i > 120) throw new Error('Un Pokémon del equipo no se puede leer');
          emu.runFrame();
        }
        for (let i = 0; i < count; i++) emu.write('main', monAt(i), otherPid(view().bytes(monAt(i), 236)!, 0x40 + i));
        return null;
      }
      case 'fill': {
        const v = view();
        const count = v.u32(monAt(0) - 4)!;
        for (let i = count; i < 6; i++) emu.write('main', monAt(i), otherPid(v.bytes(monAt(i % count), 236)!, i));
        emu.write('main', monAt(0) - 4, Uint8Array.of(6, 0, 0, 0));
        return null;
      }
      case 'save': {
        // El juego puede tener alguno descifrado a medias (no se lee): se espera a un momento en que se lean todos. Si
        // uno está roto de verdad no llega nunca, y hay que saberlo.
        const whole = () => Array.from({ length: view().u32(monAt(0) - 4)! }, (_, i) => monOrigin(view().bytes(monAt(i), 236)!)).every((m) => m !== null);
        for (let i = 0; !whole(); i++) {
          if (i > 120) throw new Error('Un Pokémon del equipo no se puede leer');
          emu.runFrame();
        }
        const run = story.run();
        const mons = party.read();
        const profile = saveBlock() + at.profile;
        return {
          run: isUnavailable(run) ? run.reason : `${run.name} ${run.trainerId}`,
          money: view().u32(profile + 20),
          mons: isUnavailable(mons)
            ? []
            : mons.mons.map((m, i) => {
                const origin = monOrigin(emu.read('main', { address: saveBlock() + at.party + 8 + i * 236, length: 236 })!.raw.slice());
                return {
                  pid: m.pid,
                  species: m.species,
                  level: m.level,
                  hp: m.hp,
                  maxHp: m.maxHp,
                  egg: m.egg,
                  exp: origin?.exp,
                  evs: Object.values(m.evs).reduce((a, b) => a + b, 0),
                  moves: origin?.moves.map((x) => moveName(x)).join('/'),
                  ot: origin?.trainerId,
                };
              }),
        };
      }
      case 'code':
        return battleCode().fn;
      case 'intro': {
        const env = word(word(duo() + BOX_AT + BOX.task * 4) + 12);
        return word(env + 4) + '/' + word(env + 8);
      }
      case 'scripted':
        return word(duo() + BOX_AT + BOX.scripted * 4) & 255;
      case 'repel':
        return setRepel(emu, saveBlock(), program, o.steps);
      case 'radar': {
        const { radar } = program;
        if (!radar) throw new Error('Este juego no tiene Pokéradar');
        const { at, location } = field()!;
        const chain = word(at + radar.chain);
        // El juego borra una cadena sin ninguna mata a la vista (`PokeRadar_ClearIfAllOutOfView`). En la primera (0x1c):
        // `active` en 0xc y la posición, en coma fija y con 16 unidades por casilla, en 0x1c.
        const fixed = (tile: number) => (tile * 16 + 8) << 12;
        emu.write('main', chain + 0x28, new Uint8Array(Uint32Array.of(o.on ? 1 : 0).buffer));
        emu.write('main', chain + 0x38, new Uint8Array(Int32Array.of(fixed(location.x), 0, fixed(location.z)).buffer));
        return emu.write('main', chain + radar.active, Uint8Array.of(o.on ? 1 : 0));
      }
      case 'balls': {
        if (!program.bag) throw new Error('No se sabe dónde lleva este juego las Balls');
        const at = saveBlock() + program.bag.balls;
        if (o.give !== undefined) emu.write('main', at, new Uint8Array(Uint16Array.of(o.give, 5).buffer));
        return bytes(at, 16);
      }
      case 'captured': {
        const at = duo() + 0x6c00;
        for (let k = 0; k < Math.min(word(at), 2); k++) if ((word(at + 4 + k * 240) & 255) === 2) return word(at + 8 + k * 240);
        return null;
      }
      case 'catches':
        return bytes(duo() + 0x6be0, 40);
      case 'flag': {
        const flag = saveBlock() + at.flags + (o.id >> 3);
        const mask = 1 << (o.id & 7);
        const old = view().u8(flag)!;
        if (o.value !== undefined) emu.write('main', flag, Uint8Array.of(o.value ? old | mask : old & ~mask));
        return old & mask ? 1 : 0;
      }
      case 'variable': {
        const variable = saveBlock() + at.vars + (o.id - 0x4000) * 2;
        if (o.value !== undefined) emu.write('main', variable, new Uint8Array(Uint16Array.of(o.value).buffer));
        return view().u16(variable);
      }
      case 'block':
        return bytes(saveBlock(), 0x1000);
      case 'parts': {
        const pages = program.wildSpecial?.pages;
        if (!pages) return null;
        const out: number[][] = [];
        // Cada entrada: su número, lo que mide y dónde está. Detrás de la última, los números dejan de seguir.
        for (let at = saveBlock() + pages.at; word(at) === out.length && word(at + 4) > 0; at += pages.size) {
          out.push(bytes(saveBlock() + pages.data + word(at + pages.location), word(at + 4)));
        }
        return out;
      }
      case 'pid':
        return pidAt(view(), o.pid);
      case 'context': {
        // El combate se busca por su forma, como sin datos de versión (`findBattlePointer`): solo se fía del motor para el
        // equipo, y el contexto sale del puntero de `battleLayout`. La búsqueda tarda: se recuerda el puntero.
        const own = isUnavailable(party) ? null : party.read();
        if (!own || isUnavailable(own)) return null;
        const v = view();
        const pids = new Set(own.mons.map((m) => m.pid));
        const rootOf = (at: number | null) => (at === null ? null : v.u32(at));
        let root = rootOf(battlePointer);
        if (!root || !v.contains(root)) root = rootOf((battlePointer = findBattlePointer(program, v, pids)));
        const ctx = root && v.contains(root) ? v.u32(root + program.battleLayout.context) : null;
        return ctx && v.contains(ctx) ? [...(v.bytes(ctx, o.length) ?? [])] : null;
      }
    }
  };
  return { obey, trace, status };
}
