// Prueba con el juego real la revancha contra entrenadores vencidos (`REMATCH`, ADR 0071), con el motor como lo usa la app:
// habla con uno, espera la pregunta y la contesta. Nunca escribe en el .sav, pero dale una copia.
// Uso (desde la raíz): pnpm --filter @ss-link/tools rematch -- <rom> <copia.sav> [--casos ganar,perder,…] [--lideres todos|261,318] [--capturas <carpeta>]
// Casos: ganar (dos veces seguidas), perder, no, sin-app, estado, hermanos, pareja. Con --lideres, además o en vez de ellos,
// un combate con cada uno de esos líderes, por su número de entrenador.
// En X e Y (`xy.ts`), con una copia del archivo main de la partida fija, los mismos casos y otros dos: primera y guardar.
// Con Esmeralda, los casos son los de `../emerald/rematch.ts`.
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
  systemFor,
  type VideoFrame,
  romBytes,
} from '@ss-link/core';
import { BATTLE, DUO_BATTLE, PARTY, REMATCH, type RematchAsk } from '@ss-link/family-pokemon';
import { n3dsSystem } from '@ss-link/system-3ds';
import { gbaSystem } from '@ss-link/system-gba';
import { ndsSystem } from '@ss-link/system-nds';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { plugins } from '../../apps/desktop/src/plugins';
import { battleButton } from '../battle/field';
import { EMERALD_CASES, rematchOfEmerald } from '../emerald/rematch';
import { rematchXY, testing } from '../engines';
import { exitCode, required } from '../game';
import { png } from '../headless/png';
import { toTheMap } from '../story/save-game';
import { CASES_XY, rematchInXY, WHERE_ONLY, whereXY } from './xy';

type Key = keyof typeof JOYPAD;
const CASES = ['ganar', 'perder', 'no', 'sin-app', 'estado', 'hermanos', 'pareja'];
const FACING: Key[] = ['UP', 'DOWN', 'LEFT', 'RIGHT'];

const from = process.env.INIT_CWD ?? process.cwd();
const args = process.argv.slice(2).filter((a) => a !== '--');
const option = (name: string) => {
  const at = args.indexOf(name);
  return at >= 0 ? args.splice(at, 2)[1] : undefined;
};
const wantedLeaders = option('--lideres');
const wantedCases = option('--casos')?.split(',');
const shotsDir = option('--capturas');
const [romPath, savPath] = args.filter((a) => a !== WHERE_ONLY).map((a) => resolve(from, a));
const system = romPath ? systemFor(romPath, plugins) : null;
const inXY = system === n3dsSystem;
const emerald = system === gbaSystem;
const all: readonly string[] = inXY ? CASES_XY : emerald ? EMERALD_CASES : CASES;
const cases = wantedCases ?? (wantedLeaders ? [] : all);
if (!savPath || cases.some((c) => !all.includes(c))) {
  console.error(`Uso: pnpm --filter @ss-link/tools rematch -- <rom> <copia.sav> [--casos ${all.join(',')}] [--lideres todos|<n>,…] [--capturas <carpeta>]`);
  process.exit(1);
}

let failed = 0;
let now = '';
const check = (ok: boolean, what: string) => {
  console.log(`${ok ? 'bien' : 'MAL '}  ${now}: ${what}`);
  if (!ok) failed++;
  return ok;
};
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

async function main() {
  if (emerald) {
    const good = await rematchOfEmerald(romPath, savPath, cases, wantedLeaders ?? null, shotsDir ? resolve(from, shotsDir) : null);
    console.log(good ? 'todo bien' : 'hay comprobaciones mal');
    return good ? 0 : 1;
  }
  if (inXY) {
    if (args.includes(WHERE_ONLY)) return whereXY(romPath, savPath).then(() => 0);
    const leaders = rematchXY.leaders.map((l) => l.trainer);
    const wanted = wantedLeaders === 'todos' ? leaders : (wantedLeaders?.split(',').map(Number) ?? []);
    if (wanted.some((n) => !leaders.includes(n))) throw new Error(`Los líderes de este juego son ${leaders.join(', ')}`);
    return (await rematchInXY(romPath, savPath, cases, wanted, shotsDir ? resolve(from, shotsDir) : null)) ? 0 : 1;
  }
  const rom = new Uint8Array(readFileSync(romPath));
  const id = await identifyRom(romBytes(rom), romPath, plugins);
  if (!id?.match) throw new Error('Ningún motor reconoce la ROM');
  const match = id.match;
  const helpers = testing(match, 'gameCommands', 'testData', 'rematchTest');
  const data = helpers.testData(match);
  const test = helpers.rematchTest(match);
  const reader = { read: async (offset: number, length: number) => rom.slice(offset, offset + length) };
  const work = mkdtempSync(join(tmpdir(), 'sslink-revancha-'));
  process.on('exit', () => rmSync(work, { recursive: true, force: true }));

  const emu = new LibretroEmulator(resolve(__dirname, '..', '..', 'cores', 'melondsds_libretro.dll'), { system: work, save: work }, ndsSystem.memoryMap);
  let image: VideoFrame | null = null;
  if (shotsDir) emu.onVideo((f) => (image = { ...f, rgba: f.rgba.slice() }));
  emu.load(rom, romPath);
  emu.writeSaveRam(new Uint8Array(readFileSync(savPath)));
  const ports = new PortRegistry();
  ports.set(MEMORY, emu);
  ports.set(ROM, reader);
  const capabilities = new CapabilityRegistry();
  const engine = plugins.engines.find((e) => e.id === match.engineId)!;
  engine.activate({ ...id, match, locale: 'es', capabilities, ports, events: new EventBus<CoreEvents>(), memory: (r, p) => emu.read(r ?? 'main', p) }, match);
  const [rematch, battles, party, duel] = [capabilities.get(REMATCH), capabilities.get(BATTLE), capabilities.get(PARTY), capabilities.get(DUO_BATTLE)];
  if (isUnavailable(rematch)) throw new Error(rematch.reason);
  if (isUnavailable(battles) || isUnavailable(party) || isUnavailable(duel)) throw new Error('Faltan los combates o el equipo');
  console.log(`juego: ${match.label}`);
  toTheMap(emu, data.toTheMap);

  const commands = helpers.gameCommands(emu, capabilities, match);
  type Order = Parameters<typeof commands.obey>[0];
  const ask = (order: Order) => commands.obey(order);
  /** Lo que hace la app en cada fotograma: preguntar al motor y, si alguien espera, contestar. */
  let app = true;
  let together = false;
  let answer: boolean | null = null;
  let asked: RematchAsk | null = null;
  const run = (frames: number, keys: Key[] = []) => {
    emu.setInput({ buttons: keys.reduce((mask, k) => mask | (1 << JOYPAD[k]), 0), pointer: { x: 0, y: 0, pressed: false } });
    for (let i = 0; i < frames; i++) {
      if (together) duel.expect(true);
      const got = app ? rematch.update(true) : null;
      asked = got && !isUnavailable(got) ? got : null;
      if (asked && answer !== null) rematch.answer(answer);
      if (together) duel.exchange([]);
      emu.runFrame(false);
    }
    emu.setInput({ buttons: 0, pointer: { x: 0, y: 0, pressed: false } });
  };
  const shot = (name: string) => {
    if (!shotsDir) return;
    const dir = resolve(from, shotsDir);
    mkdirSync(dir, { recursive: true });
    emu.runFrame(true);
    if (image) png(join(dir, `${now.replace(/\W+/g, '-')}-${name}.png`), image);
  };
  const where = () => ask({ op: 'where' }) as { map: number; busy: boolean } | null;
  const waitFor = (what: string, ok: () => boolean, frames: number, keys: Key[] = []) => {
    for (let i = 0; i < frames && !ok(); i += 20) {
      run(4, keys);
      run(16);
    }
    if (ok()) return true;
    shot('parado');
    return check(false, `${what} (espera agotada)`);
  };
  const free = () => where()?.busy === false;
  const talk = () => {
    answer = null;
    run(4, ['A']);
    run(40);
    return waitFor('sale la pregunta', () => asked !== null, 1500, ['A']);
  };
  /** Lo que ha cambiado en la partida. */
  const changes = (before: Uint8Array) => {
    const after = test.story(emu);
    return [...before.keys()].filter((i) => before[i] !== after[i]).map((i) => `0x${i.toString(16)}: ${before[i]} → ${after[i]}`);
  };

  const untouched = (before: Uint8Array) => {
    const changed = changes(before);
    check(!changed.length, `sin cambios en la partida${changed.length ? `: ${changed.join(', ')}` : ''}`);
  };

  /** De la respuesta al mapa otra vez. */
  const fight = async (size?: number) => {
    if (!waitFor('empieza el combate', () => where() === null, 2400, ['B'])) return false;
    // En una versión sin la dirección del combate, `BATTLE` lo busca cada pocos segundos de reloj.
    const read = () => {
      const b = battles.read();
      return isUnavailable(b) ? null : b;
    };
    let battle = read();
    // Y recién empezado, el rival aún no tiene nombre.
    for (let i = 0; i < 120 && !battle?.foes[0]?.trainer; i++) {
      run(16);
      await pause(60);
      battle = read();
    }
    const foes = battle?.foes.map((f) => `${f.trainer}: ${f.mons.map((m) => `${m.species} Nv. ${m.level}`).join(', ')}`).join(' + ');
    check(battle?.kind === 'trainer' && battle.foes[0].mons.length > 0, `es un combate de entrenador (${foes})`);
    if (size !== undefined) check(battle?.foes[0].mons.length === size, 'con su equipo entero');
    run(300);
    shot('combate');
    const next = battleButton(60);
    let hp = battle?.foes.flatMap((f) => f.mons.map((m) => m.hp)) ?? [];
    let still = 0;
    for (let i = 0; i < 1800 && where() === null; i++) {
      const old = hp.join();
      hp = read()?.foes.flatMap((f) => f.mons.map((m) => m.hp)) ?? hp;
      still = hp.join() === old ? still + 1 : 0;
      const key = next(hp);
      run(8, [still % 60 > 45 ? 'B' : key]); // subir de nivel, aprender un movimiento…
      run(8);
    }
    const back = waitFor('vuelve al mapa', free, 1500, ['B']);
    run(120);
    shot('despues');
    return back;
  };

  ask({ op: 'prepare', evolution: false, solo: true });
  test.allBadges(emu);
  const strength = (strong: boolean) => test.strength((order) => ask(order as Order), strong);
  strength(true);
  // La carga de las tablas de la ROM que usan los combates retenidos va por promesas.
  duel.expect(true);
  await pause(1500);
  duel.expect(false);
  run(30);
  const start = emu.saveState()!;

  const approaching = required(data.roles.approaching);
  type Place = Awaited<ReturnType<typeof test.leaders>>[number];
  const goTo = (place: Place) => {
    const walk = place.walk;
    ask({ op: 'flag', id: test.trainerFlag + place.trainer, value: true });
    if (place.hiddenBy) ask({ op: 'flag', id: place.hiddenBy, value: false });
    for (const flag of place.flags ?? []) ask({ op: 'flag', id: flag, value: true });
    if (place.variable) ask({ op: 'variable', id: place.variable[0], value: place.variable[1] });
    ask({ op: 'travel', map: place.map, x: place.x, y: place.y, height: place.height, facing: FACING.indexOf(walk) });
    run(420);
    if (place.walk === 'UP') test.sameFloor(emu, place);
    for (let i = 0; i < 6; i++) run(16, [walk]);
    run(30);
  };
  const reset = () => {
    emu.loadState(start);
    app = true;
    together = false;
    answer = null;
    run(30);
  };

  const ordinary: Place = { ...approaching, walk: approaching.walk ?? 'UP' };
  for (now of cases) {
    reset();
    if (now === 'perder') strength(false);
    const place = now === 'hermanos' ? test.twins : ordinary;
    goTo(place);
    const before = test.story(emu);
    const map = where()?.map;
    if (now === 'pareja') {
      together = true;
      run(60);
    }
    if (!talk()) continue;
    run(60);
    shot('pregunta');
    check(asked!.trainer === place.trainer || now === 'hermanos', `pregunta por el entrenador ${place.trainer} (${asked!.trainer})`);
    check(!asked!.leader, 'que no es un líder');
    run(300);
    check(asked !== null, 'espera parado lo que haga falta');
    switch (now) {
      case 'no':
        answer = false;
        run(60);
        check(free(), 'al decir que no, el mapa queda libre');
        untouched(before);
        if (talk()) check(true, 'y se le puede volver a pedir');
        break;
      case 'sin-app':
        app = false;
        run(300);
        check(!free(), 'sin la app, la frase espera al botón, como en el juego');
        run(4, ['A']);
        run(60);
        check(free(), 'y al pulsarlo se acaba');
        untouched(before);
        break;
      case 'estado': {
        const saved = emu.saveState()!;
        answer = false;
        run(60);
        check(free(), 'se contesta que no');
        answer = null;
        emu.loadState(saved);
        run(30);
        check(asked !== null, 'al cargar un estado de antes, vuelve a preguntar');
        answer = true;
        await fight();
        untouched(before);
        break;
      }
      case 'pareja':
        answer = true;
        if (!waitFor('el combate espera al compañero', () => duel.phase() === 'challenged', 2400, ['B'])) break;
        check(true, 'el combate espera al compañero');
        duel.fightAlone();
        await fight();
        break;
      case 'perder':
        answer = true;
        await fight();
        check(where()?.map !== map, 'al perder, al Centro Pokémon');
        check((ask({ op: 'beaten', trainers: [place.trainer] }) as number[])[0] === 1, 'y sigue vencido');
        break;
      default:
        answer = true;
        await fight(now === 'ganar' ? approaching.size : undefined);
        check(where()?.map === map, 'al ganar, sigue en su mapa');
        untouched(before);
        run(60, [place.walk]);
        if (now === 'ganar' && talk()) {
          answer = true;
          await fight(approaching.size);
        }
    }
  }

  const wanted =
    wantedLeaders === undefined
      ? []
      : (await test.leaders(reader)).filter((l) => wantedLeaders === 'todos' || wantedLeaders.split(',').includes(String(l.trainer)));
  if (wantedLeaders !== undefined && !wanted.length) throw new Error('Ese juego no tiene esos líderes');
  for (const leader of wanted) {
    now = `líder ${leader.trainer}`;
    reset();
    goTo(leader);
    if (!talk()) continue;
    const before = test.story(emu); // después de hablar: a quien no se la ha dado, le da antes su MT
    run(60);
    shot('pregunta');
    check(asked!.leader && asked!.trainer === leader.trainer, 'pregunta por él, como líder');
    answer = true;
    await fight();
    check(where()?.map === leader.map, 'al ganar, sigue en su gimnasio');
    untouched(before);
  }
  console.log(failed ? `${failed} comprobaciones mal` : 'todo bien');
  return failed ? 1 : 0;
}

main().then(
  (code) => process.exit(code),
  (err) => process.exit(exitCode(err)),
);
