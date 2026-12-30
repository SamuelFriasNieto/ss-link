// El reparto de la experiencia (ADR 0044) y el tope de nivel (ADR 0056) en Pokémon X e Y, con el juego real y una COPIA de una
// partida: con el Repartir Exp. del juego y sin él, con un huevo y un debilitado en el equipo, contra una horda, al capturar,
// con un estado guardado de la otra manera, y tras guardar y volver a abrir. Lo que tiene que ganar cada uno se calcula aquí
// con lo que da cada especie según la ROM.
// Uso (desde la raíz): pnpm --filter @ss-link/tools exp-xy -- <rom> <copia del archivo main> <carpeta-salida> [--casos=reparto|tope]
// Sin --casos, las dos partes; por separado se pueden correr a la vez.
// La partida: en el mapa, entre hierba, sin medallas, con dos Pokémon suyos de poco nivel y alguna Poké Ball la primera.
// El equipo se prepara en la memoria: el primero gana de un golpe, y con copias del último se llega a cinco.
// Las capturas llevan dibujos del juego: no las subas al repositorio.
import { isUnavailable } from '@ss-link/core';
import { BATTLE, EXP_SHARE, LEVEL_CAP } from '@ss-link/family-pokemon';
import { openGarc, romFiles } from '@ss-link/system-3ds';
import { execFile } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { editTeamXY, expShareItemXY, fillTeamXY, onlyHordesXY } from '../engines';
import { closeGame, play } from './play';

const from = process.env.INIT_CWD ?? process.cwd();
/** Al volver a abrir: la experiencia que tiene que tener cada uno. */
const REOPEN = '--quedan=';
const [romPath, savPath, outDir] = process.argv
  .slice(2)
  .filter((a) => !a.startsWith('--'))
  .map((a) => resolve(from, a));
const only = process.argv.find((a) => a.startsWith('--casos='))?.slice('--casos='.length);
if (!outDir || (only && only !== 'reparto' && only !== 'tope')) {
  console.error('Uso: pnpm --filter @ss-link/tools exp-xy -- <rom> <copia del archivo main> <carpeta-salida> [--casos=reparto|tope]');
  process.exit(1);
}
mkdirSync(outDir, { recursive: true });

/** Da a todos los rivales a la vez, y en la Ruta 2 no hay nadie a quien no le haga nada. */
const SURF = 57;
const ZIGZAGOON = 263;
/** En el equipo preparado. */
const [FIGHTER, EGG, FAINTED, SIZE] = [0, 3, 4, 5];
/** De la ROM: los datos de cada especie, y en ellos, cuánta experiencia da. */
const YIELD = { archive: 'a/2/1/8', at: 0x22 };
/** En la pantalla de abajo. */
const TOUCH = { bag: [50, 215], balls: [250, 45], first: [80, 45], use: [160, 215], save: [60, 180] } as const;

/** Más de lo que dura ninguno de estos combates. */
const MAX_PRESSES = 150;

let failures = 0;
const check = (ok: boolean, what: string) => {
  if (!ok) failures++;
  console.log(`${ok ? 'bien' : 'MAL '} ${what}`);
};

async function open() {
  const game = await play(romPath, readFileSync(savPath), outDir);
  const [share, cap, battle] = [game.cap.get(EXP_SHARE), game.cap.get(LEVEL_CAP), game.cap.get(BATTLE)];
  for (const c of [share, cap, battle]) if (isUnavailable(c)) throw new Error(c.reason);
  if (isUnavailable(share) || isUnavailable(cap) || isUnavailable(battle)) throw new Error('no puede ser');
  const exp = () => {
    const all: number[] = [];
    editTeamXY(game.emu, (mon) => void all.push(mon.exp()));
    return all;
  };
  return { ...game, share, level: cap, battle, exp };
}

interface Fight {
  title: string;
  percent?: number;
  /** El tope, contado desde el nivel del primer líder. */
  offset?: number;
  item?: boolean;
  /** Una horda de cinco de este nivel. */
  horde?: number;
  capture?: boolean;
  /** Vuelve, ya en el combate, a un estado hecho con estas otras opciones. */
  loaded?: { percent: number; offset: number | null };
  shot?: string;
}

async function main(): Promise<void> {
  const { battle, emu, exp, level, onFrame, party, press, rom, run, share, shot, touch } = await open();
  let [percent, offset]: [number, number | null] = [0, null];
  let refused = '';
  onFrame(() => {
    for (const can of [share.share(percent), level.apply(offset)]) if (can !== true && 'unavailable' in can) refused ||= can.reason;
  });
  const personal = await openGarc((await romFiles(rom))!.open(YIELD.archive)!);
  /** Lo que gana quien lucha por uno salvaje. */
  const worth = async (species: number, lvl: number) => {
    const data = (await personal!.file(species))!;
    return Math.max(1, Math.floor(((data[YIELD.at] | (data[YIELD.at + 1] << 8)) * lvl) / 7));
  };
  const half = (n: number, part: number) => Math.max(1, Math.floor((n * part) / 100));

  if (party().length < 2 || !fillTeamXY(emu, SIZE)) throw new Error('La partida necesita al menos dos Pokémon');
  editTeamXY(emu, (mon, i) => {
    if (i === FIGHTER) mon.strong(SURF);
    if (i === EGG) mon.egg();
    if (i === FAINTED) mon.faint();
  });
  const start = emu.saveState()!;
  const before = exp();

  /** Un combate desde el mismo sitio: lo que ha ganado cada uno y lo que vale cada rival. */
  const fight = async (f: Fight) => {
    const stuck = (why: string): never => {
      shot('parado');
      throw new Error(`${f.title}: ${why}`);
    };
    emu.loadState(start);
    [percent, offset] = f.loaded ? [f.loaded.percent, f.loaded.offset] : [f.percent ?? 0, f.offset ?? null];
    await run(30);
    if (f.horde && !onlyHordesXY(emu, ZIGZAGOON, f.horde)) stuck('no hay tabla de salvajes');
    for (let i = 0; i < 120 && isUnavailable(battle.read()); i++) await press(i % 2 ? 'LEFT' : 'RIGHT', 35, 38);
    await run(500);
    for (let i = 0; i < 8; i++) await press('B', 45);
    const now = battle.read();
    if (isUnavailable(now)) return stuck('no ha empezado el combate');
    const foes = now.foes[0].mons;
    if (foes.length !== (f.horde ? 5 : 1)) stuck(`hay ${foes.length} rivales`);
    if (f.loaded) {
      const state = emu.saveState()!;
      [percent, offset] = [f.percent ?? 0, f.offset ?? null];
      emu.loadState(state);
      await run(5);
    }
    if (!expShareItemXY(emu, f.item ?? false)) stuck('no se puede poner el Repartir Exp.');
    if (f.capture) {
      for (const [i, at] of [TOUCH.bag, TOUCH.balls, TOUCH.first, TOUCH.use].entries()) {
        await touch(at, 90);
        if (i > 1) shot(`captura-${i}`);
      }
    }
    let out = 0;
    for (let i = 0; i < MAX_PRESSES && out < 12; i++) {
      // A lucha y pasa los textos; con B no se pone mote a quien se captura ni se aprende nada.
      await press(f.capture || i % 4 === 3 ? 'B' : 'A', 40);
      out = isUnavailable(battle.read()) ? out + 1 : 0;
      if (f.shot && i % 3 === 0 && i < 60) shot(`${f.shot}-${String(i).padStart(2, '0')}`);
    }
    if (out < 12) stuck('no termina');
    await run(120);
    const each = await Promise.all(foes.map((m) => worth(m.species, m.level)));
    return {
      gains: exp()
        .slice(0, SIZE)
        .map((e, i) => e - before[i]),
      each,
      total: each.reduce((a, b) => a + b, 0),
    };
  };
  const compare = (title: string, gains: readonly number[], wanted: readonly number[]) =>
    check(
      gains.join() === wanted.join(),
      `${title}: ganan ${gains.join(', ')}${gains.join() === wanted.join() ? '' : `, y tenían que ser ${wanted.join(', ')}`}`,
    );
  /** Quien lucha, los dos sanos, el huevo y el debilitado. */
  const wanted = (each: readonly number[], part: number) => {
    const bench = part ? each.reduce((sum, n) => sum + half(n, part), 0) : 0;
    return [each.reduce((a, b) => a + b, 0), bench, bench, 0, 0];
  };

  const sharing: (Fight & { part: number })[] = [
    { title: 'sin opción y sin Repartir Exp.', part: 0 },
    { title: 'sin opción y con Repartir Exp., como en el juego', item: true, part: 50 },
    { title: 'al 75 %, sin Repartir Exp.', percent: 75, part: 75, shot: 'reparto' },
    { title: 'al 75 %, con Repartir Exp.: no se suman', percent: 75, item: true, part: 75 },
    { title: 'al 100 %, contra una horda', percent: 100, horde: 3, part: 100, shot: 'horda' },
    { title: 'al 75 %, al capturar', percent: 75, capture: true, part: 75, shot: 'captura' },
    { title: 'apagada, con un estado guardado al 100 % y con tope', loaded: { percent: 100, offset: -6 }, part: 0 },
  ];
  for (const f of only === 'tope' ? [] : sharing) {
    const { gains, each } = await fight(f);
    compare(f.title, gains, wanted(each, f.part));
  }

  check(!refused, `las opciones se admiten siempre${refused && `: ${refused}`}`);
  if (only === 'reparto') return closeGame();

  // El tope. A la sexta parte de una horda así ya se pasa: solo cabe lo que falta, y es lo mismo caigan los que caigan a la vez.
  const { gains: capped, total } = await fight({ title: 'con el tope en el 6', percent: 100, offset: -6, horde: 30, shot: 'tope' });
  const leader = level.apply(offset);
  check(!isUnavailable(leader) && leader.limit === 6, `el tope es el 6 (${isUnavailable(leader) ? leader.reason : `${leader.leader}, Nv. ${leader.level}`})`);
  const team = party();
  check(
    [0, 1, 2].every((i) => team[i].level === 6 && capped[i] < total),
    `y contra una horda del 30, que da ${total}, se quedan en el nivel ${team
      .slice(0, 3)
      .map((m) => m.level)
      .join(', ')}, con ${exp().join(', ')} de experiencia`,
  );
  const [mediumSlow, mediumFast] = [Math.floor((6 * 6 ** 3) / 5) - 15 * 36 + 600 - 140, 6 ** 3];
  check(exp().slice(0, 3).join() === [mediumSlow, mediumFast, mediumFast].join(), 'justo la del nivel 6, ni un punto más');
  const evs = () =>
    party()
      .slice(0, 3)
      .map((m) => Object.values(m.evs).reduce((a, b) => a + b, 0))
      .join();
  // Al subir de nivel, el juego le ha devuelto sus características.
  editTeamXY(emu, (mon, i) => i === FIGHTER && mon.strong(SURF));
  const reached = { exp: exp().join(), evs: evs() };
  for (let i = 0; i < 120 && isUnavailable(battle.read()); i++) await press(i % 2 ? 'LEFT' : 'RIGHT', 35, 38);
  let out = 0;
  for (let i = 0; i < MAX_PRESSES && out < 12; i++) {
    await press(i % 4 === 3 ? 'B' : 'A', 40);
    out = isUnavailable(battle.read()) ? out + 1 : 0;
  }
  await run(120);
  check(out >= 12 && exp().join() === reached.exp && evs() === reached.evs, `en el siguiente combate ya no ganan nada, tampoco puntos de esfuerzo (${evs()})`);
  check(!refused, `y las opciones se siguen admitiendo${refused && `: ${refused}`}`);

  // Guardar y volver a abrir.
  const before2 = emu.saveRam();
  await press('X', 120);
  await touch(TOUCH.save, 200);
  for (let i = 0; i < 6; i++) await press('A', 100);
  const after = emu.saveRam();
  const saved = !!after && !!before2 && Buffer.compare(after, before2) !== 0;
  check(saved, 'se guarda la partida');
  const keep = exp().slice(0, 3).join();
  closeGame();
  if (!saved) return;
  const path = join(outDir, 'tope.main');
  writeFileSync(path, after);
  const args = [...process.execArgv, __filename, romPath, path, outDir, REOPEN + keep];
  const text = await new Promise<string>((done) => execFile(process.execPath, args, { encoding: 'utf8' }, (_, stdout, stderr) => done(stdout || stderr)));
  const line = text.split(/\r?\n/).find((l) => /^(bien|MAL )/.test(l));
  check(!!line?.startsWith('bien'), `al volver a abrirla: ${line?.slice(5) ?? text.trim()}`);
}

/** El arranque con la partida que se acaba de guardar. */
async function reopened(keep: string): Promise<void> {
  const { exp, party } = await open();
  const now = exp().slice(0, 3).join();
  check(
    now === keep &&
      party()
        .slice(0, 3)
        .every((m) => m.level === 6),
    `nivel ${party()
      .slice(0, 3)
      .map((m) => m.level)
      .join(', ')} y ${now} de experiencia`,
  );
  closeGame();
}

const keep = process.argv.find((a) => a.startsWith(REOPEN))?.slice(REOPEN.length);
(keep ? reopened(keep) : main())
  .then(() => {
    console.log(failures ? `${failures} no están bien` : 'todo bien');
    process.exit(failures ? 1 : 0);
  })
  .catch((err: Error) => {
    console.error(err);
    closeGame();
    process.exit(1);
  });
