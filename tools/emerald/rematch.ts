// La revancha contra entrenadores vencidos de Pokémon Esmeralda con el juego de verdad (`REMATCH`, ADR 0071), con el motor
// como lo usa la app: habla con uno, espera la pregunta y la contesta. Al acabar cada combate guarda en el juego y compara esa
// partida con la misma guardada sin combatir: solo puede cambiar lo que cambia cualquier combate.
// La usan `rematch` con una copia de una partida, y `cli.ts` con su `hierba.sav`.
import { isUnavailable } from '@ss-link/core';
import { BATTLE, PARTY, type PartyMon, REMATCH, type RematchAsk, STORY } from '@ss-link/family-pokemon';
import { partyMon } from '@ss-link/family-pokemon/testing';
import { spawn } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  battleChangesEmerald,
  bossesEmerald,
  type EmeraldFoe,
  findFoeEmerald,
  progressEmerald,
  rematchEmerald,
  savedMapEmerald,
  setEmeraldTeam,
  waitRematchEmerald,
} from '../engines';
import { check, fromRom, ready } from './game';
import { openSave } from './travel';

export const EMERALD_CASES = [
  'ganar',
  'perder',
  'no',
  'sin-app',
  'estado',
  'hermanas',
  'hermanas-perder',
  'hermanas-no',
  'lider-perder',
  'lider-no',
  'pokenav',
] as const;
type Case = (typeof EMERALD_CASES)[number];
/** Los casos van en tantos procesos, a la vez. */
const PARTS = 6;
const SURF = { id: 57, pp: 15 };
/** El primero, debilitado: así también se ve que el juego saca al siguiente. */
const strong = (pid: number, species: number, hp = 400): PartyMon =>
  partyMon({
    pid,
    species,
    nickname: 'PRUEBA',
    level: 100,
    hp,
    maxHp: 400,
    stats: { hp: 400, atk: 999, def: 999, spa: 999, spd: 999, spe: 999 },
    moves: [SURF],
  });
const STRONG = [strong(0x111, 258, 0), strong(0x222, 260), strong(0x333, 382)];
const ONE = [strong(0x111, 258, 0), strong(0x222, 260)];
/** Contra uno solo va el primero: con otro detrás, el juego pediría elegirlo. La pareja no reta si no hay dos. */
const WEAK = [0x444, 0x555].map((pid) => partyMon({ pid, species: 129, nickname: 'PRUEBA', level: 2, hp: 1, maxHp: 11, moves: [{ id: 150, pp: 40 }] }));

async function run(what: string, romPath: string, outDir: string, save: string): Promise<void> {
  const stopped: { shot?: () => void } = {};
  try {
    await play(what, romPath, outDir, save, stopped);
  } catch (err) {
    stopped.shot?.();
    throw err;
  }
}

async function play(what: string, romPath: string, outDir: string, save: string, stopped: { shot?: () => void }): Promise<void> {
  let app = true;
  let answer: boolean | null = null;
  let asked: RematchAsk | null = null;
  /** Lo que hace la app en cada fotograma. */
  let tick: () => void = () => {};
  const { game, player, arrive, go } = await openSave(romPath, outDir, save, () => tick());
  const { emu } = game;
  stopped.shot = () => game.shot(`${what}-parado`);
  const [rematch, battle, party, story] = [game.capability(REMATCH), game.capability(BATTLE), game.capability(PARTY), game.capability(STORY)];
  tick = () => {
    const got = app ? rematch.update(true) : null;
    asked = isUnavailable(got) ? null : got;
    if (asked && answer !== null) rematch.answer(answer);
  };
  const said = () => asked; // que TypeScript no lo dé por nulo
  arrive(savedMapEmerald(emu.saveRam()!));
  player.knowField();
  const progress = progressEmerald(emu);
  const good = (text: string, ok: boolean) => {
    check(`${what}: ${text}`, ok);
    console.log(`bien  ${what}: ${text}`);
  };

  // Con la historia pasada: los líderes vencidos y su MT dada, y la octava medalla, con la que obedece cualquiera.
  for (const { key } of bossesEmerald) {
    progress.before(key);
    story.catchUp([key]);
    player.run(2);
  }
  progress.put({ clear: [rematchEmerald.leagueWon] }); // con ella ganada, Norman espera en la entrada
  waitRematchEmerald(emu, null);
  setEmeraldTeam(emu, STRONG);

  const goTo = (foe: EmeraldFoe) => {
    progress.put({ set: [rematchEmerald.trainerFlag + foe.trainer], clear: foe.hiddenBy ? [foe.hiddenBy] : [] });
    go(foe.map);
    const { x, y } = findFoeEmerald(emu, foe);
    go(foe.map, { x, y: y + 1 });
    player.unseen();
    player.run(4, 'UP');
    player.run(30);
  };
  const talk = () => {
    answer = null;
    player.until('la pregunta', () => said() !== null, ['A'], 3_000);
    player.run(60);
  };
  const free = () => {
    player.run(40);
    return player.onField && !progress.busy();
  };
  const fight = async (shot: string) => {
    answer = true;
    const now = () => {
      const b = battle.read();
      return isUnavailable(b) ? null : b;
    };
    player.until('el combate', () => (now()?.foes[0]?.active.length ?? 0) > 0, ['A'], 3_000);
    await fromRom(() => !!now()?.foes[0]?.trainer); // el nombre
    const [side] = now()!.foes;
    console.log(`      ${side.trainer}: ${side.mons.map((m) => `${m.species} al ${m.level}`).join(', ')}`);
    good('es un combate de entrenador, con un rival', now()!.kind === 'trainer' && !!side.trainer);
    player.run(240);
    game.shot(`${shot}-combate`);
    const end = player.frames + 30_000;
    while (now()) {
      if (player.frames > end) throw new Error('El combate no acaba');
      player.tap(now()?.foes.some((s) => s.active.some((i) => s.mons[i].hp > 0)) ? 'A' : 'B', 10);
      await new Promise((done) => setImmediate(done)); // que lo que se ha pedido a la ROM llegue
    }
    player.until('volver al mapa', () => player.onField && !progress.busy(), ['B'], 6_000);
    player.run(60);
    game.shot(`${shot}-despues`);
  };
  /** La partida guardada ahora y la guardada tras hacer algo, desde el mismo estado: qué ha cambiado, y que se vuelve a abrir. */
  const compared = async (foe: EmeraldFoe, does: () => void | Promise<void>, wanted: readonly string[]) => {
    const start = emu.saveState()!;
    const without = player.save();
    emu.loadState(start);
    player.run(1);
    await does();
    const after = player.save();
    const { usual, strange } = battleChangesEmerald(without, after);
    good(`en la partida solo cambia ${usual.join(', ')}${strange.length ? `. Y también ${strange.join('; ')}` : ''}`, !strange.length);
    for (const name of wanted) good(`cambia ${name}`, usual.includes(name));
    if (!wanted.length) good('no cambia ni el dinero ni el equipo', !usual.includes('el dinero') && !usual.includes('el equipo'));
    const file = `revancha-${what}.sav`;
    writeFileSync(join(outDir, file), after);
    good('al volver a abrirla sigue vencido', await child(['abrir', romPath, outDir, file, String(foe.trainer)]));
  };
  const asks = (foe: EmeraldFoe, leader: boolean) => {
    game.shot(`${what}-pregunta`);
    good(`pregunta por el ${foe.trainer}${leader ? ', como líder' : ''}`, said()?.trainer === foe.trainer && said()?.leader === leader);
  };

  const lose = async (foe: EmeraldFoe, leader: boolean) => {
    goTo(foe);
    setEmeraldTeam(emu, foe === twins ? WEAK : WEAK.slice(0, 1));
    const { map } = player.place;
    await compared(foe, async () => {
      talk();
      asks(foe, leader);
      await fight(what);
      good('al perder, al último Centro Pokémon', player.place.map !== map);
      good(
        'y con el equipo curado',
        ready(party.read()).mons.every((m) => m.hp === m.maxHp),
      );
    }, ['la casilla y el mapa', 'el dinero']);
  };
  const refuse = async (foe: EmeraldFoe, leader: boolean) => {
    goTo(foe);
    await compared(foe, () => {
      talk();
      asks(foe, leader);
      player.run(300);
      good('espera lo que haga falta', said() !== null);
      answer = false;
      player.run(4);
      good('al decir que no, el mapa queda libre', free());
      talk();
      good('y al hablarle otra vez vuelve a preguntar', said() !== null);
      answer = false;
      player.run(4);
      good('y se le puede decir otra vez que no', free());
    }, []);
  };

  const { ordinary, twins, pokenav, leaders } = rematchEmerald;
  switch (what as Case) {
    case 'ganar': {
      goTo(ordinary);
      const { map } = player.place;
      await compared(ordinary, async () => {
        for (const time of ['1', '2']) {
          talk();
          asks(ordinary, false);
          await fight(`${what}-${time}`);
          good('al ganar, sigue en su sitio', player.place.map === map);
        }
      }, ['el dinero', 'el equipo']);
      break;
    }
    case 'perder':
      await lose(ordinary, false);
      break;
    case 'no':
      await refuse(ordinary, false);
      break;
    case 'hermanas-perder':
      await lose(twins, false);
      break;
    case 'hermanas-no':
      await refuse(twins, false);
      break;
    case 'lider-perder':
      await lose(leaders[0], true);
      break;
    case 'lider-no':
      await refuse(leaders[0], true);
      break;
    case 'sin-app':
      goTo(ordinary);
      talk();
      app = false;
      player.run(400);
      good('sin la app, la frase espera al botón, como en el juego', progress.busy());
      player.tap('A', 30);
      good('y al pulsarlo se acaba', free());
      break;
    case 'estado': {
      goTo(ordinary);
      talk();
      const saved = emu.saveState()!;
      answer = false;
      player.run(4);
      good('se contesta que no', free());
      answer = null;
      emu.loadState(saved);
      player.run(10);
      good('un estado guardado a media pregunta la vuelve a hacer', said()?.trainer === ordinary.trainer);
      await fight(what);
      break;
    }
    case 'hermanas': {
      goTo(twins);
      setEmeraldTeam(emu, ONE);
      for (let i = 0; i < 12; i++) player.tap('A', 30);
      good('con uno solo que pueda luchar no se pregunta', said() === null);
      player.until('despedirse', () => !progress.busy(), ['B'], 1_000);
      setEmeraldTeam(emu, [...ONE, strong(0x333, 382)]);
      await compared(twins, async () => {
        talk();
        asks(twins, false);
        await fight(what);
      }, ['el dinero']);
      break;
    }
    case 'pokenav': {
      goTo(pokenav);
      waitRematchEmerald(emu, pokenav.waiting);
      let questions = 0;
      const before = tick;
      tick = () => {
        before();
        if (said()) questions++;
      };
      player.until('la revancha del juego', () => !isUnavailable(battle.read()), ['A'], 4_000);
      good('con una revancha del PokéNav esperando, va esa, sin preguntar', questions === 0);
      await fight(`${what}-la-del-juego`);
      good('y después no queda ninguna pregunta pendiente', said() === null);
      waitRematchEmerald(emu, null);
      await compared(pokenav, async () => {
        talk();
        asks(pokenav, false);
        await fight(what);
      }, ['el dinero']);
      break;
    }
    default: {
      const leader = rematchEmerald.leaders.find((l) => String(l.trainer) === what)!;
      goTo(leader);
      await compared(leader, async () => {
        talk();
        asks(leader, true);
        await fight(what);
        good('al ganar, sigue en su gimnasio', player.place.map === leader.map);
      }, ['el dinero']);
    }
  }
}

/** La partida que se acaba de guardar: se abre y ese entrenador sigue vencido. */
async function reopen(romPath: string, outDir: string, save: string, trainer: number): Promise<void> {
  const { game, arrive } = await openSave(romPath, outDir, save);
  arrive(savedMapEmerald(game.emu.saveRam()!));
  check('no está vencido', progressEmerald(game.emu).flag(rematchEmerald.trainerFlag + trainer));
}

/** En otro proceso: cada uno solo puede abrir el juego una vez. */
async function child(args: readonly string[]): Promise<boolean> {
  const proc = spawn(process.execPath, [...process.execArgv, __filename, ...args], { stdio: 'inherit' });
  return (await new Promise((done) => proc.on('close', done))) === 0;
}

async function all(romPath: string, outDir: string, save: string, names: readonly string[]): Promise<boolean> {
  const left = [...names];
  const failed: string[] = [];
  const worker = async () => {
    for (let name = left.shift(); name; name = left.shift()) if (!(await child(['probar', romPath, outDir, save, name]))) failed.push(name);
  };
  await Promise.all(Array.from({ length: Math.min(PARTS, names.length) }, worker));
  if (failed.length) console.error(`revancha: mal ${failed.join(', ')}`);
  return !failed.length;
}

/** Para `rematch`: con una partida cualquiera, que solo se lee. `leaders`: null, ninguno; `todos`, o sus números. True si todo está bien. */
export async function rematchOfEmerald(romPath: string, sav: string, cases: readonly string[], leaders: string | null, shots: string | null): Promise<boolean> {
  const known: readonly string[] = EMERALD_CASES;
  const wanted = rematchEmerald.leaders.map((l) => String(l.trainer)).filter((id) => leaders === 'todos' || leaders?.split(',').includes(id));
  const unknown = cases.filter((c) => !known.includes(c));
  if (unknown.length || (leaders !== null && !wanted.length)) throw new Error(`No hay ese caso o ese líder. Casos: ${known.join(', ')}`);
  const dir = shots ?? mkdtempSync(join(tmpdir(), 'sslink-revancha-'));
  mkdirSync(dir, { recursive: true });
  copyFileSync(sav, join(dir, 'partida.sav'));
  try {
    return await all(romPath, dir, 'partida.sav', [...cases, ...wanted]);
  } finally {
    if (!shots) rmSync(dir, { recursive: true, force: true });
  }
}

/** `outDir` tiene ya `hierba.sav`. */
export async function checkRematch(romPath: string, outDir: string): Promise<void> {
  check('la revancha', await all(romPath, outDir, 'hierba.sav', [...EMERALD_CASES, ...rematchEmerald.leaders.map((l) => String(l.trainer))]));
}

if (require.main === module) {
  const [what, romPath, outDir, save, name] = process.argv.slice(2);
  (what === 'abrir' ? reopen(romPath, outDir, save, Number(name)) : run(name, romPath, outDir, save)).then(
    () => process.exit(0),
    (err: Error) => {
      console.error(`MAL   ${name}: ${err.message}`);
      process.exit(1);
    },
  );
}
