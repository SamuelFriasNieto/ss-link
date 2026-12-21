// Uno de los dos juegos de tools/duo-battle, en su propio proceso (ADR 0005). Usa el motor tal como la app: la capacidad
// DUO_BATTLE. Obedece al coordinador (cli.ts), que hace de jugadores y de sala.
import { JOYPAD, LibretroEmulator } from '@ss-link/adapter-libretro-desktop';
import { CapabilityRegistry, EventBus, identifyRom, isUnavailable, MEMORY, PortRegistry, ROM, type CoreEvents, type MemoryPart, type MemoryView, type VideoFrame } from '@ss-link/core';
import { decodePartyPk4, monOrigin, moveName } from '@ss-link/family-pokemon';
import { hgssEngine } from '@ss-link/engine-pokemon-hgss';
import { BATTLE, DUO_BATTLE, PLAYER_BATTLE, type DuoPacket, EXP_SHARE, LEVEL_CAP, PARTY, STORY } from '@ss-link/family-pokemon';
import { CodeFinder, fingerprint, ndsSystem } from '@ss-link/system-nds';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { BATTLE_LAYOUT, findBattlePointer } from '../../packages/engines/pokemon-hgss/src/battle';
import { findBattleCode, findPokedexGetter } from '../../packages/engines/pokemon-hgss/src/duo-battle/functions';
import { BLOCK_SIZE, BOX, BOX_AT, CALL, PARTY as TEAM, SETUP } from '../../packages/engines/pokemon-hgss/src/duo-battle/program';
import { readField } from '../../packages/engines/pokemon-hgss/src/overworld/field';
import { CALLER_SIZE, freeMemory, GameCaller } from '../../packages/engines/pokemon-hgss/src/overworld/game-call';
import { findGameCode } from '../../packages/engines/pokemon-hgss/src/overworld/game-code';
import { png } from '../headless/png';
import { type App, openApp } from './app';
import type { Answer, Order, WirePacket } from './orders';

/** `speed`: como la app acelerada, el motor solo se entera de uno de cada tantos fotogramas (ADR 0021). */
const [romPath, savPath, speedText = '1'] = process.argv.slice(2);
const speed = Math.max(1, Number(speedText));
let ticks = 0;
const received: DuoPacket[] = [];
/** `sub_020538C0(mapa en marcha, mapa, puerta, x, y, dirección)`: lleva al jugador a una casilla. */
const TRAVEL = fingerprint('b530 b085 1c04 9808 9100 9003 9809 2120 9004 200b 9201 9302 .... .... 1c02 2000');
/** Otra función es igual salvo por la tarea que lanza. La de esta va justo detrás de ella. */
const TRAVEL_TASK = { readAt: 26 * 2, after: 0x91 };

async function main(): Promise<void> {
  if (process.env.SKIP_DEX) (globalThis as { SKIP_DEX?: boolean }).SKIP_DEX = true;
  if (process.env.SKIP_ADD) (globalThis as { SKIP_ADD?: boolean }).SKIP_ADD = true;
  const work = mkdtempSync(join(tmpdir(), 'sslink-duo-'));
  process.on('exit', () => rmSync(work, { recursive: true, force: true }));
  const rom = new Uint8Array(readFileSync(romPath));
  const id = await identifyRom(rom, romPath, { systems: [ndsSystem], families: [], engines: [hgssEngine], features: [] });
  if (!id?.match) throw new Error('No es un HeartGold o SoulSilver que el motor reconozca');
  const emu = new LibretroEmulator(resolve(__dirname, '..', '..', 'cores', 'melondsds_libretro.dll'), { system: work, save: work }, ndsSystem.memoryMap);
  let image: VideoFrame | null = null;
  emu.onVideo((f) => (image = { ...f, rgba: f.rgba.slice() }));
  emu.load(rom, romPath);
  emu.writeSaveRam(new Uint8Array(readFileSync(savPath)));
  const ports = new PortRegistry();
  ports.set(MEMORY, emu);
  ports.set(ROM, { size: rom.length, read: async (offset, length) => rom.slice(offset, offset + length) });
  const capabilities = new CapabilityRegistry();
  const ctx = { ...id, match: id.match, capabilities, ports, events: new EventBus<CoreEvents>(), memory: (region?: string, part?: MemoryPart) => emu.read(region ?? 'main', part) };
  hgssEngine.activate(ctx, id.match);
  let app: App | null = null;
  const [duel, party, story, expShare] = [capabilities.get(DUO_BATTLE), capabilities.get(PARTY), capabilities.get(STORY), capabilities.get(EXP_SHARE)];
  const player = capabilities.get(PLAYER_BATTLE);
  let contest = false;
  // OverlayManager de Battle_Run. Args apunta al setup, proc_state lo precede.
  let manager = 0;
  let stats = 0;
  let marks = 0;
  const states = new Set<number>();
  const word = (address: number) => emu.read('main',{ address, length: 4 })?.u32(address) ?? 0;
  let mailbox = 0;
  const trace = () => {
    const setup = word(mailbox + BOX.setup*4);
    if (!setup || !word(mailbox + BOX.active*4)) return;
    if (!stats) stats = word(setup + 0x144);
    if (!manager && ticks % 8 === 0) {
      const v = view();
      manager = pidAt(v, setup).find(a => v.u32(a - 12) === 12 && (v.u32(a - 4) ?? 99) < 16) ?? 0;
    }
    if (manager && word(manager) === setup) {
      const state = word(manager - 4);
      states.add(state);
      if (state === 13) marks |= word(setup + SETUP.levelUps);
    }
  };
  const cap = capabilities.get(LEVEL_CAP);
  let offset: number | null | undefined;
  let percent: number | null = null;
  let state: Uint8Array | null = null;
  if (isUnavailable(duel) || isUnavailable(party) || isUnavailable(story) || isUnavailable(expShare)) throw new Error('El motor no ofrece los combates en pareja');

  const view = (): MemoryView => emu.read('main')!;
  /** Dónde guarda el juego el puntero al combate, si ya se ha encontrado (`context`). */
  let battlePointer: number | null = null;
  let fieldPointer = 0;
  const field = () => {
    fieldPointer ||= findGameCode(view())?.fieldPointer ?? 0;
    const f = fieldPointer ? readField(emu, 'main', fieldPointer) : 'none';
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
  const caller = new GameCaller(emu, 'main');
  /** Pide al juego que ejecute una función y espera. */
  const call = (func: number, args: number[]) => {
    const f = field();
    if (!f || !caller.start(f.playerTask, { func, args })) throw new Error('El juego no admite ahora una llamada');
    for (let i = 0; i < 60 && caller.running(); i++) emu.runFrame();
  };

  /** Lo mismo con el mapa ocupado por un combate que espera: por el buzón del motor, que sigue vivo. */
  const callHeld = (func: number, args: number[]) => {
    const box = ((freeMemory((a) => view().u32(a))!.to - CALLER_SIZE - BLOCK_SIZE) & ~0xf) + BOX_AT;
    const put = (field: number, ...values: number[]) => emu.write('main', box + field * 4, new Uint8Array(Uint32Array.from(values).buffer));
    put(BOX.func, func | 1, ...Array.from({ length: 7 }, (_, i) => args[i] ?? 0));
    put(BOX.ifAddress, 0, 0);
    put(BOX.call, CALL.asked);
    for (let i = 0; i < 60 && view().u32(box + BOX.call * 4) !== CALL.done; i++) emu.runFrame();
  };

  const still = { x: 0, y: 0, pressed: false };
  const point = ([x, y]: [number, number]) => ({ x: Math.round((x / 256) * 0xfffe - 0x7fff), y: Math.round(((y + 192) / 384) * 0xfffe - 0x7fff), pressed: true });

  const obey = (o: Order): unknown => {
    switch (o.op) {
      case 'status': {
        battleCode();
        const status = player.status();
        mailbox = ((freeMemory(a => view().u32(a))!.to - CALLER_SIZE - BLOCK_SIZE) & ~15) + BOX_AT;
        return status;
      }
      case 'reserve': return player.reserve();
      case 'leave': return player.surrender();
      case 'left': return player.opponentLeft();
      case 'challenge': {
        if (!player.prepare(o.side, { double: o.double, wager: o.wager, exp: !!o.exp }, o.team)) throw new Error('No se pudo preparar');
        contest = true;
        return player.start();
      }
      case 'record': {
        const get = new CodeFinder(view()).only(fingerprint('b5f8 1c0f 1c05 1c38 .... .... 1c04 1c28 1c39 .... .... 1c28 1c39 .... .... 1c06'));
        if (!get) throw new Error('No se encuentra GameStats_GetCapped');
        const base = saveBlock();
        const address = o.offset === undefined ? stats : base + o.offset;
        if (!mailbox || address <= base || address >= base + 0x10000) throw new Error('No se encuentra el récord');
        const values = [21, 22, 23, 24].map(index => {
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
        const mons = [0, 1].map(i => {
          const at = monAt(i);
          callHeld(battleCode().fn.getMon, [at, 160, 0]);
          const status = word(mailbox + BOX.returned * 4);
          const mon = decodePartyPk4(view().bytes(at, TEAM.mon)!)!;
          return { status, item: mon.item, moves: mon.moves };
        });
        return { flags, mons };
      }
      case 'info': {
        const battle = word(word(battleCode().commandsPointer) + 8);
        const parties = [0, 1, 2, 3].map(i => word(word(battle + 0x68 + 4 * i) + TEAM.count));
        return { states: [...states], result: player.outcome(), server: word(battle + 0x23fc) & 255,
          parties, marks, levels: word(mailbox + BOX.levelUps * 4) };
      }
      case 'run': {
        emu.setInput({ buttons: (o.keys ?? []).reduce((m, k) => m | (1 << JOYPAD[k as keyof typeof JOYPAD]), 0), pointer: o.touch ? point(o.touch) : still });
        const out: WirePacket[] = [];
        // Lo que llega espera al siguiente fotograma que oiga el motor, como en la sala.
        received.push(...(o.packets ?? []).map(([from, type, data]) => ({ from, type, data: new Uint8Array(Buffer.from(data, 'base64')) })));
        for (let i = 0; i < o.frames; i++) {
          const heard = ticks++ % speed === 0;
          if (heard && offset !== undefined && !isUnavailable(cap)) {
            const result = cap.apply(offset);
            if (isUnavailable(result)) throw new Error(result.reason);
          }
          if (heard && percent !== null) expShare.share(percent);
          if (app && heard) app.frame();
          else if (!app && heard && o.engine !== false) for (const p of (contest ? player : duel).exchange(received.splice(0))) out.push([p.from, p.type, Buffer.from(p.data).toString('base64')]);
          if (contest) trace();
          emu.runFrame(i === o.frames - 1);
        }
        return { out, phase: duel.phase(), challenge: duel.challenge(), outcome: app ? null : duel.outcome() };
      }
      case 'expect':
        return duel.expect(o.partner, o.wild);
      case 'alone':
        return duel.fightAlone();
      case 'together':
        return duel.fightTogether(o.settings, o.level);
      case 'solo':
        return duel.soloSettings(o.settings);
      case 'join':
        return duel.join(o.challenge);
      case 'beside':
        if (!duel.fightBeside) throw new Error('El motor no sabe ser el compañero retenido');
        return duel.fightBeside(o.challenge);
      case 'gone':
        return duel.partnerGone();
      case 'available': {
        const a = duel.available();
        return a === true ? true : a.reason;
      }
      case 'friends': {
        const f = field();
        return f && f.characters.filter((c) => c.id >= 232 && c.id <= 245).map((c) => ({ id: c.id, x: c.x, z: c.z }));
      }
      case 'story': {
        const run = story.run();
        return isUnavailable(run) ? run.reason : run && `${run.name} ${run.trainerId}`;
      }
      case 'saved': {
        let hash = 0x811c9dc5;
        for (const b of emu.saveRam()!) hash = Math.imul(hash ^ b, 0x01000193) >>> 0;
        return hash;
      }
      case 'where': {
        const f = field();
        return f && { map: f.map, x: f.location.x, z: f.location.z, busy: f.busy };
      }
      case 'travel': {
        const code = new CodeFinder(view());
        const at = code.only(TRAVEL, (a) => code.pointerAt(a + TRAVEL_TASK.readAt) === a + TRAVEL_TASK.after);
        if (at === null) throw new Error('No encuentro la función que lleva al jugador a otro mapa');
        return call(at, [field()!.at, o.map, 0xffffffff, o.x, o.y, o.facing]);
      }
      case 'unbeat': {
        // La bandera de entrenador vencido (1360 + número), en la copia en memoria.
        const block = saveBlock();
        for (const t of o.trainers) {
          const a = block + 0xdf4 + 368 * 2 + ((1360 + t) >> 3);
          emu.write('main', a, Uint8Array.of(view().u8(a)! & ~(1 << ((1360 + t) & 7))));
        }
        return null;
      }
      case 'beaten': {
        const block = saveBlock();
        return o.trainers.map((t) => (view().u8(block + 0xdf4 + 368 * 2 + ((1360 + t) >> 3))! >> ((1360 + t) & 7)) & 1);
      }
      case 'rename': {
        // Otra ficha, para que se note si las partidas se mezclan.
        const at = saveBlock() + 0x74;
        const name = view().u16(at)!;
        emu.write('main', at, new Uint8Array(Uint16Array.of(name + 1).buffer));
        emu.write('main', at + 16, new Uint8Array(Uint32Array.of(123456, o.money).buffer));
        return null;
      }
      case 'opponents': {
        const box = ((freeMemory((a) => view().u32(a))!.to - CALLER_SIZE - BLOCK_SIZE) & ~0xf) + BOX_AT;
        const setup = view().u32(box + BOX.setup * 4)!;
        return [1, 3].flatMap(side => {
          const party = view().u32(setup + SETUP.parties + side * 4)!;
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
        emu.write('main', setup + 0x1c, new Uint8Array(Uint32Array.of(o.trainer).buffer));
        if (o.second !== undefined) emu.write('main', setup + 0x24, new Uint8Array(Uint32Array.of(o.second).buffer));
        return callHeld(fn.loadTrainers, [setup, view().u32(field()!.at + 12)!, 11]);
      }
      case 'tasks': {
        // Qué está haciendo el juego, para cuando se queda parado: las tareas del mapa, cada una con su paso.
        field();
        const v = view();
        const at = v.u32(fieldPointer)!;
        const chain: string[] = [];
        for (let t = v.u32(at + 0x10)!; t && chain.length < 8; t = v.u32(t)!) chain.push(`${v.u32(t + 4)!.toString(16)}:${v.u32(t + 8)}`);
        return `${chain.join(' < ') || 'ninguna'}; mapa ${v.u32(at + 0x6c) ? 'en marcha' : 'parado'}; ${duel.phase()}`;
      }
      case 'exp': {
        // Con las funciones del juego, como las llama el motor. El valor va en un sitio que nadie usa.
        setMon(o.slot ?? 0, 8, o.exp);
        return call(battleCode().fn.calcStats, [monAt(o.slot ?? 0)]);
      }
      case 'set':
        return setMon(o.slot, o.what, o.value);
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
      case 'cap': {
        if (isUnavailable(cap)) throw new Error(cap.reason);
        const info = cap.apply(0);
        if (isUnavailable(info) || !info.limit) throw new Error('No hay tope');
        offset = o.level === null ? null : o.level - info.limit;
        return cap.apply(offset);
      }
      case 'share': {
        const can = expShare.share((percent = o.percent));
        return can === true ? true : can.reason;
      }
      case 'state':
        if (o.load) return emu.loadState(state!);
        return (state = emu.saveState()) !== null;
      case 'moves':
        return duel.moves().map((m) => ({ ...m, named: moveName(m.move), known: m.knows.map(moveName) }));
      case 'learn': {
        const [m] = duel.moves();
        return m && duel.learn(m.pid, m.move, o.instead);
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
        const at = saveBlock() + 0x74;
        return {
          run: isUnavailable(run) ? run.reason : `${run.name} ${run.trainerId}`,
          money: view().u32(at + 20),
          mons: isUnavailable(mons)
            ? []
            : mons.mons.map((m, i) => {
                const origin = monOrigin(emu.read('main', { address: saveBlock() + 0xa0 + 8 + i * 236, length: 236 })!.raw.slice());
                return { pid: m.pid, species: m.species, level: m.level, hp: m.hp, maxHp: m.maxHp, egg: m.egg, exp: origin?.exp, evs: Object.values(m.evs).reduce((a, b) => a + b, 0), moves: origin?.moves.map((x) => moveName(x)).join('/'), ot: origin?.trainerId };
              }),
        };
      }
      case 'app':
        app = openApp(ctx, o.url, o.name, id.match!.label, o.onMap);
        return null;
      case 'enter':
        return app!.join(o.code);
      case 'exit':
        return app!.leave();
      case 'click':
        return app!.click(o.request);
      case 'panel':
        return { panel: app!.panel(), news: app!.news(), busiest: app!.busiest() };
      case 'shot':
        if (image) png(o.file, image);
        return null;
      case 'sav':
        writeFileSync(o.file, emu.saveRam()!);
        return null;
      case 'code':
        return battleCode().fn;
      case 'poke':
        return emu.writeCode('main', [{ address: o.address, bytes: new Uint8Array(Uint16Array.from(o.halves).buffer) }]);
      case 'block':
        return saveBlock();
      case 'pid':
        return pidAt(view(), o.pid);
      case 'duo':
        return (freeMemory((a) => view().u32(a))!.to - CALLER_SIZE - BLOCK_SIZE) & ~0xf;
      case 'peek':
        return [...(emu.read('main', { address: o.address, length: o.length })?.raw ?? [])];
      case 'battle': {
        const battle = capabilities.get(BATTLE);
        return isUnavailable(battle) ? battle : battle.read();
      }
      case 'party':
        return isUnavailable(party) ? party : party.read();
      case 'context': {
        // El combate se busca por su forma, como sin datos de versión (`findBattlePointer`): solo se fía del motor para el
        // equipo, y el contexto sale del puntero de `BATTLE_LAYOUT`. La búsqueda tarda: se recuerda el puntero.
        const own = isUnavailable(party) ? null : party.read();
        if (!own || isUnavailable(own)) return null;
        const v = view();
        const pids = new Set(own.mons.map((m) => m.pid));
        const rootOf = (at: number | null) => (at === null ? null : v.u32(at));
        let root = rootOf(battlePointer);
        if (!root || !v.contains(root)) root = rootOf((battlePointer = findBattlePointer(v, pids)));
        const ctx = root && v.contains(root) ? v.u32(root + BATTLE_LAYOUT.context) : null;
        return ctx && v.contains(ctx) ? [...(v.bytes(ctx, o.length) ?? [])] : null;
      }
    }
  };
  const monAt = (slot: number) => saveBlock() + 0xa0 + 8 + slot * 236;
  const setMon = (slot: number, what: number, value: number) => {
    const free = view().u32(0x023ffda0)!;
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
    const found = pidAt(v, mons.mons[0].pid).find((a) => v.u32(a - 8) === 6 && v.u32(a - 4)! >= mons.mons.length && v.u32(a - 4)! <= 6 && isPointed(v, a - 8 - 0xa0));
    if (found === undefined) throw new Error('No encuentro el bloque de la partida');
    return found - 8 - 0xa0;
  };
  const pidAt = (v: MemoryView, pid: number) => {
    const words = new Uint32Array(v.raw.slice().buffer);
    const out: number[] = [];
    for (let i = words.indexOf(pid); i >= 0; i = words.indexOf(pid, i + 1)) out.push(0x02000000 + i * 4);
    return out;
  };
  const isPointed = (v: MemoryView, address: number) => new Uint32Array(v.raw.slice(0x110000, 0x120000).buffer).includes(address);
  const heldSetup = () => {
    const v = view();
    const task = v.u32(field()!.at + 0x10)!;
    return v.u32(v.u32(task + 12)! + 0x10)!;
  };

  process.on('message', ({ id: n, order }: { id: number; order: Order }) => {
    let answer: Answer;
    try {
      answer = { id: n, result: obey(order) };
    } catch (err) {
      answer = { id: n, error: String((err as Error).stack ?? err) };
    }
    process.send!(answer);
  });
  process.send!({ id: 0, result: id.match.label });
}

main().catch((err: Error) => {
  process.send!({ id: 0, error: String(err.stack) });
});
