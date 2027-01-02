// Prueba con el juego real los intercambios (`TRADE`, ADR 0082), con el motor como lo usa la app: para el mapa, cambia el
// primero del equipo por uno que llega «de otro jugador», ve la escena y abre otra vez la partida guardada. Nunca escribe
// en el .sav, pero dale una copia.
// Uso (desde la raíz): pnpm --filter @ss-link/tools trade -- <rom> <copia.sav> [--casos evoluciona,piedra,…] [--capturas <carpeta>]
// Casos: evoluciona (Graveler), piedra (con Piedra Eterna, no), objeto (Onix con Revestimiento Metálico, que se gasta),
// huevo, seguidos (dos), cierre (la app se cierra en mitad de la escena), cancelar y, en Blanco y Negro, mutuo (Shelmet por
// Karrablast, que solo evolucionan cambiándose entre sí). Cada uno, en su proceso, de tres en tres.
import { JOYPAD, LibretroEmulator } from '@ss-link/adapter-libretro-desktop';
import {
  CapabilityRegistry,
  type CoreEvents,
  EventBus,
  identifyRom,
  isUnavailable,
  MEMORY,
  PortRegistry,
  ROM,
  romBytes,
  STATE_LOCK,
  type VideoFrame,
} from '@ss-link/core';
import { fromWire, OVERWORLD, PARTY, POSITION, toWire, TRADE, type TradeState } from '@ss-link/family-pokemon';
import { partyMon, rawPk4, rawPk5 } from '@ss-link/family-pokemon/testing';
import { ndsSystem } from '@ss-link/system-nds';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { plugins } from '../../apps/desktop/src/plugins';
import { testing, type TradeTest } from '../engines';
import { exitCode, UnavailableTest } from '../game';
import { png } from '../headless/png';
import { toTheMap } from '../story/save-game';

const CASES = ['evoluciona', 'piedra', 'objeto', 'huevo', 'seguidos', 'cierre', 'cancelar', 'mutuo'];
const AT_ONCE = 3;
const from = process.env.INIT_CWD ?? process.cwd();
const args = process.argv.slice(2).filter((a) => a !== '--');
const option = (name: string) => {
  const at = args.indexOf(name);
  return at >= 0 ? args.splice(at, 2)[1] : undefined;
};
const cases = option('--casos')?.split(',') ?? CASES;
const shotsDir = option('--capturas');
const [romPath, savPath] = args.map((a) => resolve(from, a));
if (!savPath || cases.some((c) => !CASES.includes(c))) {
  console.error(`Uso: pnpm --filter @ss-link/tools trade -- <rom> <copia.sav> [--casos ${CASES.join(',')}] [--capturas <carpeta>]`);
  process.exit(1);
}

/** Lo que manda el otro jugador. La experiencia, la de su nivel: al evolucionar, el juego lo calcula todo con ella. */
const [GRAVELER, GOLEM, ONIX, STEELIX, TOGEPI] = [75, 76, 95, 208, 175];
const [EVERSTONE, METAL_COAT] = [229, 233];
const EXP_AT = 0x10;
/** Donde van los IVs, el bit que dice que tiene mote. */
const IVS_AT = 0x38;
const NICKNAMED = 0x80000000;
const TACKLE = 33;
const rawOf = ({ format }: TradeTest) => (format === 'pk5' ? rawPk5 : rawPk4);
const giftOf = (kind: TradeTest, species: number, { item = 0, exp = 21760, egg = false, pid = 0x12345678 } = {}) =>
  toWire(
    rawOf(kind)(partyMon({ pid, species, nickname: 'AMIGO', level: 30, hp: 60, maxHp: 60, item, egg, moves: [{ id: TACKLE, pp: 35 }] }), {
      edit(data) {
        data.setUint32(EXP_AT, exp, true);
        data.setUint32(IVS_AT, (data.getUint32(IVS_AT, true) | NICKNAMED) >>> 0, true); // si no, al evolucionar cambia de nombre
      },
    }),
    kind.format,
  );
/** Para las partidas con un solo Pokémon. */
const teamOf = (kind: TradeTest): [Uint8Array, Uint8Array] => [
  rawOf(kind)(partyMon({ pid: 0x34567890, species: 387, nickname: 'PRUEBA', level: 14, hp: 40, maxHp: 40, moves: [{ id: TACKLE, pp: 35 }] })),
  rawOf(kind)(partyMon({ pid: 0x45678901, species: 19, nickname: 'PRUEBA', level: 14, hp: 40, maxHp: 40, moves: [{ id: TACKLE, pp: 35 }] })),
];
const PARTNER = { name: 'Eco', id: 12345, female: true };

async function runCase(name: string): Promise<number> {
  let failed = 0;
  const check = (ok: boolean, what: string) => {
    console.log(`${ok ? 'bien' : 'MAL '}  ${name}: ${what}`);
    if (!ok) failed++;
  };
  const rom = new Uint8Array(readFileSync(romPath));
  const id = await identifyRom(romBytes(rom), romPath, plugins);
  if (!id?.match) throw new Error('Ningún motor reconoce la ROM');
  const match = id.match;
  const { testData, tradeTest } = testing(match, 'testData', 'tradeTest');
  const [data, kind] = [testData(match), tradeTest(match)];
  const gift = (species: number, more?: Parameters<typeof giftOf>[2]) => giftOf(kind, species, more);
  const mates = name === 'mutuo' ? kind.mates : undefined;
  if (name === 'mutuo' && !mates) throw new UnavailableTest('en este juego nadie evoluciona según por quién se cambie');

  const open = async (sav: Uint8Array, first = false) => {
    const work = mkdtempSync(join(tmpdir(), 'sslink-intercambio-'));
    const emu = new LibretroEmulator(resolve(__dirname, '..', '..', 'cores', 'melondsds_libretro.dll'), { system: work, save: work }, ndsSystem.memoryMap);
    let image: VideoFrame | null = null;
    if (shotsDir) emu.onVideo((f) => (image = { ...f, rgba: f.rgba.slice() }));
    emu.load(rom, romPath);
    emu.writeSaveRam(sav);
    const ports = new PortRegistry();
    ports.set(MEMORY, emu);
    ports.set(ROM, { read: async (offset: number, length: number) => rom.slice(offset, offset + length) });
    const capabilities = new CapabilityRegistry();
    const engine = plugins.engines.find((e) => e.id === match.engineId)!;
    engine.activate({ ...id, match, locale: 'es', capabilities, ports, events: new EventBus<CoreEvents>(), memory: (r, p) => emu.read(r ?? 'main', p) }, match);
    const trade = capabilities.get(TRADE);
    const [partyCap, positionCap, lock, world] = [
      capabilities.get(PARTY),
      capabilities.get(POSITION),
      capabilities.get(STATE_LOCK),
      capabilities.get(OVERWORLD),
    ];
    if (isUnavailable(trade)) throw new UnavailableTest(trade.reason);
    if (isUnavailable(partyCap) || isUnavailable(positionCap) || isUnavailable(lock) || isUnavailable(world))
      throw new Error('Falta el equipo, la posición o el candado');
    toTheMap(emu, data.toTheMap);
    // Ya cambiado, el equipo se queda como está.
    kind.prepare(emu, teamOf(kind), first && mates ? fromWire(gift(mates[0], { pid: 0x56789012 })) : undefined);
    const run = (frames: number, key?: keyof typeof JOYPAD, each: () => void = () => undefined) => {
      emu.setInput({ buttons: key ? 1 << JOYPAD[key] : 0, pointer: { x: 0, y: 0, pressed: false } });
      for (let i = 0; i < frames; i++) {
        each();
        emu.runFrame(false);
      }
      emu.setInput({ buttons: 0, pointer: { x: 0, y: 0, pressed: false } });
    };
    const team = () => {
      const read = partyCap.read();
      return isUnavailable(read) ? [] : read.mons;
    };
    const where = () => {
      const read = positionCap.read();
      return isUnavailable(read) ? '' : `${read.mapId}:${read.x},${read.y}`;
    };
    const shot = (what: string) => {
      if (!shotsDir) return;
      const dir = resolve(from, shotsDir);
      mkdirSync(dir, { recursive: true });
      emu.runFrame(true);
      if (image) png(join(dir, `${name}-${what}.png`), image);
    };
    const close = () => {
      emu.unload();
      rmSync(work, { recursive: true, force: true });
    };
    // El trozo del mapa se lee de la ROM con promesas, y el equipo puede estar a medio descifrar.
    for (let i = 0; i < 200 && (trade.status().busy !== null || !trade.party()); i++) {
      await new Promise((done) => setTimeout(done, 5));
      run(4);
    }
    return { emu, trade, lock, run, team, where, shot, close };
  };
  type Game = Awaited<ReturnType<typeof open>>;

  const moves = (game: Game) => {
    const start = game.where();
    for (const key of ['LEFT', 'RIGHT', 'UP', 'DOWN'] as const) {
      game.run(24, key);
      game.run(20);
      if (game.where() !== start) return true;
    }
    return false;
  };
  const hold = (game: Game, received: ReturnType<typeof gift>) => {
    const mine = game.trade.party()?.[0];
    if (!mine) return false;
    let ok = false;
    for (let i = 0; i < 60 && !ok; i++) {
      ok = game.trade.prepare(0, game.trade.party()?.[0]?.wire ?? mine.wire, received, PARTNER);
      if (!ok) game.run(1);
    }
    for (let i = 0; i < 60 && game.trade.state() === 'holding'; i++) game.run(1);
    return ok && game.trade.state() === 'held';
  };
  /** Hasta que acabe, pulsando A de vez en cuando: la evolución lo pide. `stop`: dejarlo ahí. */
  const finish = (game: Game, label: string, stop = Infinity): TradeState => {
    for (let i = 0; i < Math.min(12000, stop); i += 60) {
      if (game.trade.state() !== 'trading') break;
      game.run(4, i % 120 ? undefined : 'A', () => game.trade.state());
      game.run(56, undefined, () => game.trade.state());
      if (i % 600 === 0) game.shot(`${label}${String(i).padStart(5, '0')}`);
    }
    return game.trade.state();
  };

  const wanted = {
    evoluciona: { gift: gift(GRAVELER), species: GOLEM, item: 0 },
    piedra: { gift: gift(GRAVELER, { item: EVERSTONE }), species: GRAVELER, item: EVERSTONE },
    objeto: { gift: gift(ONIX, { item: METAL_COAT, exp: 27000 }), species: STEELIX, item: 0 },
    ...(mates && { mutuo: { gift: gift(mates[1]), species: mates[2], item: 0 } }),
    huevo: { gift: gift(TOGEPI, { egg: true, exp: 0 }), species: TOGEPI, item: 0 },
  }[name] ?? { gift: gift(GRAVELER), species: GOLEM, item: 0 };

  const game = await open(new Uint8Array(readFileSync(savPath)), true);
  const before = game.team();
  const saved = game.emu.saveRam()!.slice();
  const changed = () => game.emu.saveRam()!.some((b, i) => b !== saved[i]);
  check(game.trade.status().busy === null, `se puede intercambiar${game.trade.status().busy ?? ''}`);
  check(hold(game, wanted.gift), 'el juego se para');
  check(game.lock.locked, 'no deja cargar estados');
  const still = game.where();
  game.run(60, 'LEFT', () => game.trade.state());
  check(game.where() === still && !changed() && game.team()[0]?.pid === before[0].pid, 'parado no cambia nada');

  if (name === 'cancelar') {
    game.trade.cancel();
    game.run(30);
    check(game.trade.state() === 'idle' && !game.lock.locked && !changed(), 'se suelta sin tocar la partida');
    check(moves(game), 'el jugador se mueve');
    check(hold(game, wanted.gift), 'se puede volver a parar');
    game.run(700); // la app ya no pregunta
    check(moves(game), 'sin la app, el juego se suelta solo');
    game.close();
    return failed;
  }
  check(game.trade.go(), 'acepta la orden');
  if (name === 'cierre') {
    finish(game, '', 1500); // el primer guardado tarda unos 950 fotogramas
    check(game.trade.state() === 'trading' && changed(), 'la partida ya está guardada durante la escena');
  } else {
    check(finish(game, '') === 'done', `acaba guardado (${game.trade.state()})`);
    game.run(60);
    if (name === 'seguidos') {
      check(hold(game, gift(ONIX, { exp: 27000, pid: 0x23456789 })), 'el juego se para otra vez');
      check(game.trade.go() && finish(game, 'b') === 'done', 'el segundo también acaba');
      game.run(60);
      wanted.species = ONIX;
    }
    const [mon] = game.team();
    check(mon?.species === wanted.species && mon.nickname === 'AMIGO' && mon.item === wanted.item, `queda ${mon?.species} «${mon?.nickname}» con ${mon?.item}`);
    check(!game.lock.locked && moves(game), 'el jugador se mueve');
  }
  game.shot('final');
  const sav = game.emu.saveRam()!.slice();
  game.close();

  const again = await open(sav);
  const team = again.team();
  const species = name === 'cierre' ? GRAVELER : wanted.species;
  check(
    team[0]?.species === species && team[0].nickname === 'AMIGO' && !team.some((m) => m.pid === before[0].pid),
    `al volver a abrir, ${team.map((m) => m.species)}`,
  );
  check(team.length === before.length && team.slice(1).every((m, i) => m.pid === before[i + 1].pid), 'el resto del equipo sigue igual');
  check(moves(again), 'y se puede jugar');
  again.shot('reabierta');
  again.close();
  return failed;
}

async function main(): Promise<number> {
  if (cases.length === 1) return (await runCase(cases[0])) ? 1 : 0;
  const pending = [...cases];
  let code = 0;
  const worker = async () => {
    for (let name = pending.shift(); name; name = pending.shift()) {
      const extra = shotsDir ? ['--capturas', shotsDir] : [];
      const child = spawn(process.execPath, [...process.execArgv, __filename, romPath, savPath, '--casos', name, ...extra], { stdio: 'inherit' });
      if (await new Promise((done) => child.on('close', done))) code = 1;
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, worker));
  return code;
}

main().then(
  (code) => process.exit(code),
  (err) => process.exit(exitCode(err)),
);
