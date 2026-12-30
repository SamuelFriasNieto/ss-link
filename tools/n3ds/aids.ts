// Las ayudas en Pokémon X e Y con el juego real y una COPIA de una partida: curar el equipo (ADR 0063), que sigue sano tras
// guardar y volver a abrir; el repelente constante (ADR 0065), que no sale nadie en la hierba y vuelven al quitarlo; y el
// texto de golpe (ADR 0068), en un cartel del menú y con un estado guardado de la otra manera.
// Uso (desde la raíz): pnpm --filter @ss-link/tools aids-xy -- <rom> <copia del archivo main> <carpeta-salida>
// La partida: en el mapa, con hierba a un lado y al otro del jugador, y salvajes de más de nivel 1 y menos que el primero del equipo.
// Las capturas llevan dibujos del juego: no las subas al repositorio.
import { isUnavailable, type VideoFrame } from '@ss-link/core';
import { BATTLE, INSTANT_TEXT, PARTY_CARE, REPEL, type RepelMode } from '@ss-link/family-pokemon';
import { execFile } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { editTeamXY } from '../engines';
import { closeGame, play } from './play';

const from = process.env.INIT_CWD ?? process.cwd();
const HEALTHY = '--sano';
const [romPath, savPath, outDir] = process.argv
  .slice(2)
  .filter((a) => !a.startsWith('--'))
  .map((a) => resolve(from, a));
if (!outDir) {
  console.error('Uso: pnpm --filter @ss-link/tools aids-xy -- <rom> <copia del archivo main> <carpeta-salida>');
  process.exit(1);
}
mkdirSync(outDir, { recursive: true });

/** «Guardar» en el menú, en la pantalla de abajo. */
const SAVE = [60, 180] as const;
/** Pasos por la hierba. Sin repelente, en las dos partidas fijas sale alguien mucho antes. */
const STEPS = 60;
/** Fotogramas desde que se abre el aviso de guardar en los que se mira si ya está todo escrito. */
const WRITING = { from: 20, to: 200 };

/** Lo que cambia el aviso de una vez a otra sin tocar nada: se abre algún fotograma antes o después, y se mira cada cinco. */
const JITTER = 10;

/** Dónde sale el texto del aviso de guardar, en la imagen entera. */
const NOTICE = { x: 48, y: 252, width: 290, height: 32 };
/** Cuánto hay escrito en él: sus píxeles blancos. */
function ink({ rgba, width }: VideoFrame): number {
  let white = 0;
  for (let y = NOTICE.y; y < NOTICE.y + NOTICE.height; y++)
    for (let x = NOTICE.x; x < NOTICE.x + NOTICE.width; x++) if (rgba[(y * width + x) * 4] > 200) white++;
  return white;
}

let failures = 0;
const check = (ok: boolean, what: string) => {
  if (!ok) failures++;
  console.log(`${ok ? 'bien' : 'MAL '} ${what}`);
};

async function open(path: string) {
  const game = await play(romPath, readFileSync(path), outDir);
  const [care, repel, text, battle] = [game.cap.get(PARTY_CARE), game.cap.get(REPEL), game.cap.get(INSTANT_TEXT), game.cap.get(BATTLE)];
  if (isUnavailable(care)) throw new Error(care.reason);
  if (isUnavailable(repel)) throw new Error(repel.reason);
  if (isUnavailable(text)) throw new Error(text.reason);
  if (isUnavailable(battle)) throw new Error(battle.reason);
  // Los PP base se leen de la ROM, y aquí el juego avanza casi sin soltar el hilo.
  for (let i = 0; i < 20; i++) {
    care.blocked();
    await game.run(1);
    await new Promise((done) => setTimeout(done, 20));
  }
  return { ...game, care, repel, text, fighting: () => !isUnavailable(battle.read()) };
}

async function main(): Promise<void> {
  const { care, repel, text, emu, fighting, onFrame, party, position, press, run, shot, image, touch } = await open(savPath);
  let [mode, instant]: [RepelMode, boolean] = ['off', false];
  let refused = '';
  onFrame(() => {
    for (const can of [repel.apply(mode), text.apply(instant)]) if (can !== true) refused ||= can.reason;
  });
  const start = emu.saveState()!;
  const back = async () => {
    emu.loadState(start);
    await run(30);
  };

  // El repelente. `steps`: cuántos se han dado hasta el primer salvaje, o null si no ha salido.
  const walk = async (): Promise<number | null> => {
    for (let i = 0; i < STEPS; i++) {
      await press(i % 2 ? 'LEFT' : 'RIGHT', 35, 38);
      if (fighting()) return i + 1;
    }
    return null;
  };
  const said = (steps: number | null) => (steps === null ? `nadie en ${STEPS} paseos` : `sale uno en el ${steps}`);
  const first = await walk();
  check(first !== null, `sin repelente, por la hierba: ${said(first)}`);
  if (first !== null) {
    shot('1-salvaje');
    check(care.blocked() === 'battle', 'en un combate no se cura');
  }
  for (const [wanted, level, appears] of [
    ['all', 1, false],
    ['weak', 0, false],
    ['weak', 1, true],
    ['off', 0, true],
  ] as const) {
    await back();
    if (level) editTeamXY(emu, (mon) => mon.level(level));
    mode = wanted;
    const steps = await walk();
    check((steps !== null) === appears, `«${wanted}»${level ? ', con el primero al nivel 1' : ''}: ${said(steps)}`);
  }
  mode = 'all';
  await back();
  const without = emu.saveState()!;
  mode = 'off';
  emu.loadState(without);
  await run(30);
  check((await walk()) !== null, 'un estado guardado con él puesto, y apagado: vuelven a salir');
  await back();

  // El texto: hasta que está todo escrito.
  const opening = async (on: boolean): Promise<number> => {
    await back();
    instant = on;
    await press('X', 120);
    await touch(SAVE, WRITING.from);
    const written: number[] = [];
    for (let i = 0; i < WRITING.to - WRITING.from; i += 5) {
      await run(5);
      if (i === 20) shot(`2-texto-${on ? 'de-golpe' : 'letra-a-letra'}`);
      written.push(ink(image()!));
    }
    return WRITING.from + 5 * (written.indexOf(Math.max(...written)) + 1);
  };
  const [slow, fast] = [await opening(false), await opening(true)];
  const letterByLetter = (frames: number) => Math.abs(frames - slow) <= JITTER;
  check(fast < slow - JITTER, `el aviso de guardar, escrito entero a los ${fast} fotogramas, y sin la opción, a los ${slow}`);
  const again = await opening(false);
  check(letterByLetter(again) && again > fast, `y al apagarla, con un estado cargado, otra vez a los ${again}`);
  instant = true;
  await run(5);
  const withText = emu.saveState()!;
  instant = false;
  await back();
  emu.loadState(withText);
  await run(5);
  const updated = await opening(false);
  check(letterByLetter(updated) && updated > fast, `un estado guardado con ella puesta se pone al día: a los ${updated}`);

  // La cura.
  await back();
  check(
    editTeamXY(emu, (mon) => mon.hurt()),
    'el equipo, con un PS, envenenado y sin PP',
  );
  await run(5);
  const pp = () =>
    party()
      .map((m) => `${m.hp}/${m.maxHp} PS y ${m.moves.map((move) => move.pp).join('+')} PP`)
      .join(', ');
  console.log(`      antes: ${pp()}`);
  await press('X', 120);
  shot('3-herido');
  check(care.heal() === 'not-on-field', 'con el menú abierto no se cura');
  await press('B', 90);
  check(care.heal() === 'started', 'se pide la cura');
  await run(5);
  check(
    !care.healing() && care.blocked() === 'healthy' && party().every((m) => m.hp === m.maxHp && m.moves.every((move) => move.pp > 0)),
    `y el juego lo cura: ${pp()}`,
  );
  await press('X', 120);
  shot('4-curado');
  await touch(SAVE, 200);
  const before = emu.saveRam();
  for (let i = 0; i < 6; i++) await press('A', 100);
  const after = emu.saveRam();
  const saved = !!after && !!before && Buffer.compare(after, before) !== 0;
  check(saved, 'se guarda la partida');
  check(!refused, `las opciones se admiten siempre${refused && `: ${refused}`}`);
  const at = position();
  closeGame();
  if (!saved) return;
  const path = join(outDir, 'curada.main');
  writeFileSync(path, after);
  const args = [...process.execArgv, __filename, romPath, path, outDir, HEALTHY];
  const out = await new Promise<string>((done) => execFile(process.execPath, args, { encoding: 'utf8' }, (_, stdout, stderr) => done(stdout || stderr)));
  const line = out.split(/\r?\n/).find((l) => /^(bien|MAL )/.test(l));
  check(!!line?.startsWith('bien'), `al volver a abrirla, en el mapa ${at?.mapId}: ${line?.slice(5) ?? out.trim()}`);
}

/** El arranque con la partida que se acaba de guardar. */
async function reopened(): Promise<void> {
  const { care, party } = await open(savPath);
  check(
    care.blocked() === 'healthy',
    `equipo ${care.blocked() === 'healthy' ? 'sano' : `no sano (${care.blocked()})`}: ${party()
      .map((m) => `${m.hp}/${m.maxHp}`)
      .join(', ')}`,
  );
  closeGame();
}

(process.argv.includes(HEALTHY) ? reopened() : main())
  .then(() => {
    console.log(failures ? `${failures} no están bien` : 'todo bien');
    process.exit(failures ? 1 : 0);
  })
  .catch((err: Error) => {
    console.error(err);
    closeGame();
    process.exit(1);
  });
