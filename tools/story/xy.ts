// La historia compartida de Pokémon X e Y, y de Rubí Omega y Zafiro Alfa, con el juego real (ADR 0030 y 0043): da los jefes a la partida en marcha, comprueba
// que el juego sigue y los guarda, que lo guardado es siempre lo último, y saca la lista de lo que cambia en el archivo frente
// a la misma partida guardada sin dar nada: solo puede cambiar lo que dan. Después la abre otra vez, en otro proceso.
// Pone antes a la partida en el momento de la historia que pide cada jefe, en las dos.
import { isUnavailable } from '@ss-link/core';
import { REPEL, STORY, type StoryProgress } from '@ss-link/family-pokemon';
import { execFile } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { bossesOf, changesIn, compareSaves, progressXY, programInXY } from '../engines';
import { closeGame, play } from '../n3ds/play';

/** Con esto delante, solo abre la partida y dice qué hay vencido en ella. */
export const LIST_ONLY = '--listar';
/** De cada programa: los botones del menú, en la pantalla de abajo, y un entrenador corriente, de la Ruta 3 o de la 102. */
const MENU = {
  xy: { save: [60, 180], bag: [60, 120], trainer: 1 },
  oras: { save: [243, 120], bag: [243, 60], trainer: 7 },
} as const;
/** En la bolsa, los bolsillos: del de los objetos al de las bayas. */
const POCKETS = { objetos: [17, 20], medicinas: [49, 20], mt: [81, 20], bayas: [113, 20], clave: [145, 20] } as const;

const say = (p: StoryProgress) => `${p.beaten.map((b) => b.key).join(' ') || 'ningún jefe'}; entrenadores: ${p.trainers.join(' ') || 'ninguno'}`;

async function open(rom: string, sav: string, dir: string) {
  const game = await play(rom, readFileSync(sav), dir);
  const [story, repel] = [game.cap.get(STORY), game.cap.get(REPEL)];
  if (isUnavailable(story)) throw new Error(story.reason);
  if (isUnavailable(repel)) throw new Error(repel.reason);
  const now = (): StoryProgress => {
    const [beaten, trainers] = [story.beaten(), story.trainers()];
    if (isUnavailable(beaten)) throw new Error(beaten.reason);
    if (isUnavailable(trainers)) throw new Error(trainers.reason);
    return { beaten, trainers };
  };
  const saved = () => {
    const last = story.saved();
    if (isUnavailable(last)) throw new Error(last.reason);
    return say(last);
  };
  return { ...game, repel, story, now: () => say(now()), saved };
}

export async function listXY(rom: string, sav: string): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'sslink-historia-'));
  try {
    console.log(`vencido: ${(await open(rom, sav, dir)).now()}`);
  } finally {
    closeGame();
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Abre esa partida en otro proceso: en este ya no se puede cargar otra vez el juego (ADR 0005). */
function reopened(rom: string, saved: Uint8Array, dir: string): Promise<string> {
  const copy = join(dir, 'guardada.main');
  writeFileSync(copy, saved);
  const args = [...process.execArgv, join(__dirname, 'cli.ts'), LIST_ONLY, rom, copy];
  return new Promise((done) =>
    execFile(process.execPath, args, { encoding: 'utf8' }, (_, stdout, stderr) =>
      done(/^vencido: (.*)$/m.exec(stdout)?.[1] ?? `no se ha podido abrir: ${stderr.trim()}`),
    ),
  );
}

/** True si todo está bien. `only`: esos jefes; sin ninguno, todos. `shots`: dónde dejar las capturas. */
export async function storyXY(rom: string, sav: string, only: readonly string[], shots: string | null): Promise<boolean> {
  const dir = shots ?? mkdtempSync(join(tmpdir(), 'sslink-historia-'));
  mkdirSync(dir, { recursive: true });
  let right = true;
  const check = (ok: boolean, what: string) => {
    console.log(`${ok ? 'OK   ' : 'FALLO'} ${what}`);
    right &&= ok;
  };
  try {
    const { emu, gameId, now, onFrame, position, press, repel, run, saved, shot, story, touch } = await open(rom, sav, dir);
    const program = programInXY(emu);
    const { save: SAVE, bag: BAG, trainer: TRAINER } = MENU[program];
    const all = bossesOf[program] as readonly (typeof bossesOf)['xy'][number][];
    const unknown = only.filter((key) => !all.some((b) => b.key === key));
    if (unknown.length) throw new Error(`No hay ningún jefe que se llame ${unknown.join(', ')}. Hay: ${all.map((b) => b.key).join(', ')}`);
    const bosses = all.filter((b) => !only.length || only.includes(b.key));
    const who = story.run();
    if (isUnavailable(who)) throw new Error(who.reason);
    check(who.story === program, `la partida es de ${who.name}, con ID ${who.trainerId & 0xffff}`);
    const progress = progressXY(emu);

    const save = async (): Promise<Uint8Array> => {
      const before = Buffer.from(emu.saveRam()!);
      await press('X', 120);
      await touch(SAVE, 200);
      for (let i = 0; i < 6; i++) await press('A', 100);
      const after = emu.saveRam()!.slice();
      check(Buffer.compare(before, after) !== 0, 'el juego guarda');
      await run(100);
      return after;
    };
    const start = emu.saveState();
    /** Da los jefes, uno a uno, o hace lo mismo sin darlos. Cada uno, en su momento. */
    const tell = async (giving: boolean) => {
      if (!start || !emu.loadState(start)) throw new Error('No se puede volver a un momento');
      await run(2);
      for (const boss of bosses) {
        for (const c of boss.ready ?? []) {
          if ('var' in c && progress.variable(c.var) < c.min) progress.put({ vars: [[c.var, c.min]] });
          if ('badge' in c) progress.put({ badges: [c.badge] });
          if ('flag' in c) progress.put({ set: [c.flag] });
          if ('item' in c) progress.put({ items: [c.item] });
        }
        for (const c of changesIn(gameId, [boss])) progress.put({ set: c.clear, clear: c.set });
        const gifts = giving ? story.catchUp([boss.key]) : [];
        if (giving) check(gifts.length === 1, `${boss.key}: ${gifts[0]?.got.join(', ') || 'nada más'}`);
        await run(2);
      }
    };

    // Las dos, desde el mismo momento: lo que cambia siempre al guardar no se cuenta.
    await tell(false);
    const before = now();
    const without = await save();
    check(saved() === before, `lo guardado es lo de la partida: ${before}`);
    const file = emu.saveRam()!.slice();
    await tell(true);
    const after = now();
    check(
      bosses.every((b) => after.split(/[; ]/).includes(b.key)) && story.catchUp(bosses.map((b) => b.key)).length === 0,
      'quedan todos vencidos, y pedirlos otra vez no da nada',
    );
    check(Buffer.compare(file, emu.saveRam()!) === 0 || saved() !== after, 'sin guardar, lo guardado no los tiene');
    const waiting = story.pending!();
    const doors = bosses.filter((b) => b.exit).length;
    check(!isUnavailable(waiting) && waiting.length === doors, `${doors} esperan a que entre en su gimnasio`);

    const given = await save();
    check(saved() === after, `tras guardar, lo guardado es lo último: ${saved()}`);

    const changes = compareSaves(without, given, changesIn(gameId, bosses));
    const wrong = changes.filter((c) => !c.expected);
    console.log(
      `      en la partida guardada cambian ${changes.length} cosas${bosses.length > 3 ? '' : `:${changes.map((c) => `\n        ${c.what}`).join('')}`}`,
    );
    for (const c of wrong) console.log(`      ! ${c.what}`);
    check(changes.length > 0 && wrong.length === 0, 'solo cambia lo que dan los jefes');

    // El juego sigue: anda, abre el menú y enseña lo que se le ha dado.
    // Sin salvajes, que aquí hay hierba.
    onFrame(() => void repel.apply('all'));
    const from = position();
    for (const way of ['LEFT', 'RIGHT']) await press(way, 30, 20);
    check(position()?.mapId === from?.mapId, 'el juego sigue: se puede andar');
    if (shots) {
      await press('X', 120);
      shot('menu');
      await touch(BAG, 260);
      for (const [name, at] of Object.entries(POCKETS)) {
        await touch(at, 90);
        shot(name);
      }
      for (let i = 0; i < 3; i++) await press('B', 120);
    }

    story.catchUp([], [TRAINER]);
    const more = now();
    check(more !== after && saved() === after, `con el entrenador ${TRAINER} vencido y sin guardar, lo guardado es lo de antes`);
    const last = await save();
    check(saved() === more, 'y al guardar otra vez, lo último');
    closeGame();
    const again = await reopened(rom, last, dir);
    check(again === more, `al volver a abrir la partida, sigue todo${again === more ? '' : `: ${again}`}`);
    return right;
  } finally {
    closeGame();
    if (!shots) rmSync(dir, { recursive: true, force: true });
  }
}
