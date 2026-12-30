// La revancha en Pokémon X e Y (ADR 0071) con el juego real: habla con un vencido, espera la pregunta y la contesta, con el motor
// como lo usa la app. Al entrenador se le trae delante del jugador; lo demás, su guion, su frase y el combate, son los del juego.
import { isUnavailable } from '@ss-link/core';
import { BATTLE, DUO_BATTLE, REMATCH, type RematchAsk, REPEL, STORY } from '@ss-link/family-pokemon';
import { programTails } from '@ss-link/system-3ds';
import { execFile } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { bringXY, compareSaves, editTeamXY, fillTeamXY, lendXY, progressXY, rematchXY, scenesXY } from '../engines';
import { closeGame, play } from '../n3ds/play';
import { traveller } from '../n3ds/travel';

export const CASES_XY = ['primera', 'ganar', 'perder', 'no', 'sin-app', 'estado', 'hermanos', 'pareja', 'guardar'];

interface Place {
  map: number;
  script: number;
  trainer: number;
  leader?: true;
  badge?: number;
}
/** Uno de la Ruta 2, donde empiezan las partidas fijas, y los dos de una pareja de la Ruta 6. */
const ORDINARY: Place = { map: 259, script: 3037, trainer: 37 };
const TWINS: Place[] = [
  { map: 263, script: 3069, trainer: 69 },
  { map: 263, script: 5069, trainer: 69 },
];
/** El gimnasio de Ástrid va por raíles, y no se la puede traer: habla con su guion el guía de la entrada, y se anda hasta él. */
const OLYMPIA = { trainer: 25, guide: 2 };
/** Una variable que el juego pone a cero siempre que se pierde, también con un salvaje. Va detrás de las medallas (`progressXY`). */
const ON_LOSING = 16417;
/** «Guardar» en el menú, en la pantalla de abajo. */
const SAVE = [60, 180] as const;
/** Avalancha da a los dos de enfrente. */
const ROCK_SLIDE = 157;
/** Lo que cambia en la partida por algo más que el combate. */
const MORE_THAN_A_BATTLE = /^(medalla|marca|variable|objeto|orden)/;
/** Con esto delante, solo abre la partida y dice dónde está. */
export const WHERE_ONLY = '--donde';

const where = (p: { mapId: number; x: number; y: number } | null) => (p ? `mapa ${p.mapId} (${p.x},${p.y})` : 'fuera del mapa');

export async function whereXY(rom: string, sav: string): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'sslink-revancha-'));
  try {
    const game = await play(rom, readFileSync(sav), dir);
    console.log(`sigue en ${where(game.position())} con ${game.party().length}`);
  } finally {
    closeGame();
    rmSync(dir, { recursive: true, force: true });
  }
}
/** Abre esa partida en otro proceso: en este ya no se puede cargar otra vez el juego (ADR 0005). */
function reopened(rom: string, sav: string): Promise<string> {
  const args = [...process.execArgv, join(__dirname, 'cli.ts'), WHERE_ONLY, rom, sav];
  return new Promise((done) =>
    execFile(process.execPath, args, { encoding: 'utf8' }, (_, stdout, stderr) =>
      done(/sigue en .*/.exec(stdout)?.[0] ?? `no se ha podido abrir: ${stderr.trim()}`),
    ),
  );
}

/** True si todo está bien. `leaders`: los números de los que se prueban. */
export async function rematchInXY(rom: string, sav: string, cases: readonly string[], leaders: readonly number[], shots: string | null): Promise<boolean> {
  const dir = shots ?? mkdtempSync(join(tmpdir(), 'sslink-revancha-'));
  mkdirSync(dir, { recursive: true });
  let right = true;
  let now = '';
  const check = (ok: boolean, what: string) => {
    console.log(`${ok ? 'bien' : 'MAL '}  ${now}: ${what}`);
    right &&= ok;
    return ok;
  };
  try {
    const game = await play(rom, readFileSync(sav), dir);
    const { cap, emu, onFrame, party, position, press, run, touch } = game;
    const [rematch, battles, duel, repel, story] = [cap.get(REMATCH), cap.get(BATTLE), cap.get(DUO_BATTLE), cap.get(REPEL), cap.get(STORY)];
    for (const c of [rematch, battles, duel, repel, story]) if (isUnavailable(c)) throw new Error(c.reason);
    if (isUnavailable(rematch) || isUnavailable(battles) || isUnavailable(duel) || isUnavailable(repel)) throw new Error('no puede ser');
    const end = (await programTails(game.rom))!.code.from;
    const [scenes, progress, { at, goTo, held, toShop }] = [scenesXY(emu), progressXY(emu), traveller(game)];

    /** Lo que hace la app: preguntar al motor uno de cada `every` fotogramas (más de uno, acelerada). */
    let [app, every, together, walking] = [true, 1, false, true];
    let frames = 0;
    let asked: RematchAsk | null = null;
    onFrame(() => {
      if (walking) repel.apply('all'); // que no salga un salvaje por el camino
      if (frames++ % every) return;
      if (together) {
        duel.expect(true);
        duel.exchange([]);
      }
      const got = app ? rematch.update(true) : null;
      if (got && isUnavailable(got)) throw new Error(got.reason);
      asked = got;
    });
    /** El motor lee de la ROM lo que necesita, y aquí el juego avanza casi sin soltar el hilo. */
    const settle = async (times: number) => {
      for (let i = 0; i < times; i++) {
        await run(1);
        await new Promise((done) => setTimeout(done, 20));
      }
    };
    const shot = (name: string) => game.shot(`${now.replace(/\W+/g, '-')}-${name}`);
    const fighting = () => !isUnavailable(battles.read());
    const free = () => !scenes.busy() && !fighting();
    const until = async (what: string, ok: () => boolean, presses: number, key: string | null) => {
      for (let i = 0; i < presses && !ok(); i++) await (key ? press(key, 26, 4) : run(30));
      if (ok()) return true;
      shot('parado');
      return check(false, `${what} (espera agotada en ${where(position())})`);
    };
    const talk = async () => {
      await press('A', 40);
      check(!free(), 'habla con él');
      return until('sale la pregunta', () => asked !== null, 60, 'A');
    };
    const answer = async (yes: boolean) => {
      rematch.answer(yes);
      await run(30);
    };
    const untouched = (before: Uint8Array) => {
      const after = progress.all();
      const lost = 1 + (ON_LOSING - 16384) * 2;
      const changed = [...before.keys()]
        .filter((i) => before[i] !== after[i] && !(now === 'perder' && (i === lost || i === lost + 1)))
        .map((i) => `${i}: ${before[i]} → ${after[i]}`);
      check(!changed.length, `ni medallas, ni marcas, ni variables cambian${changed.length ? `: ${changed.join(', ')}` : ''}`);
    };

    /** Del sí al mapa otra vez. */
    const fight = async (foes = 1) => {
      if (!(await until('empieza el combate', fighting, 60, null))) return false;
      await run(300);
      const read = battles.read();
      const side = isUnavailable(read) ? null : read;
      const said = side?.foes.map((f) => `${f.trainer}: ${f.mons.map((m) => `${m.species} Nv. ${m.level}`).join(', ')}`).join(' + ');
      check(side?.kind === 'trainer' && side.foes[0].active.length === foes, `es un combate de entrenador, con ${foes} en el campo (${said})`);
      shot('combate');
      // Al caer un rival el juego pregunta si se cambia de Pokémon: que no. Hay quien duerme, y entonces tarda más.
      for (let i = 0; i < 1000 && fighting(); i++) await press(i % 14 > 8 ? 'B' : 'A', 20, 4);
      const back = await until('vuelve al mapa', free, 100, 'B');
      await run(200);
      shot('despues');
      return back && check(free(), 'y el jugador queda libre');
    };

    if (!fillTeamXY(emu, 2)) throw new Error('La partida no tiene equipo');
    await settle(20);
    // Uno que cae en el primer turno, y otro ya debilitado.
    editTeamXY(emu, (mon, i) => (i ? mon.faint() : mon.hurt()));
    const weak = emu.saveState()!;
    editTeamXY(emu, (mon) => {
      mon.veteran();
      mon.strong(ROCK_SLIDE);
    });
    const route = emu.saveState()!;
    const far = leaders.length > 0 || cases.includes('hermanos');
    if (far) await toShop();
    const shop = far ? emu.saveState()! : null;

    /** Con la partida como si ya estuviera vencido, le pone delante. */
    const goBefore = async (place: Place): Promise<boolean> => {
      [app, every, together, walking] = [true, 1, false, true];
      emu.loadState(now === 'perder' ? weak : place.map === ORDINARY.map ? route : shop!);
      await run(30);
      progress.put({
        [now === 'primera' ? 'clear' : 'set']: [rematchXY.trainerFlag + place.trainer],
        badges: Array.from({ length: (place.badge ?? -1) + 1 }, (_, i) => i),
      });
      if (place.map !== ORDINARY.map) {
        await goTo(place.map);
        for (let i = 0; i < 100 && (at().mapId !== place.map || scenes.busy()); i++) await run(20);
        if (!check(at().mapId === place.map && !scenes.busy(), `llega a su mapa (${where(position())})`)) {
          shot('parado');
          return false;
        }
        await run(100);
      }
      let here: boolean;
      if (place.trainer === OLYMPIA.trainer) {
        await until('acaba la escena de la entrada', free, 40, null);
        await held(['UP'], () => false, 30);
        await held(['LEFT'], () => false, 40);
        here = lendXY(emu, OLYMPIA.guide, place.script);
      } else here = await bringXY(emu, end, place.script, run);
      if (!check(here, 'está delante')) shot('sin-nadie');
      return here;
    };

    for (now of cases) {
      const places = now === 'hermanos' ? TWINS : [ORDINARY];
      for (const place of places) {
        if (!(await goBefore(place))) continue;
        if (now === 'primera') {
          let asks = false;
          await press('A', 40);
          await until('empieza el primer combate', () => (asks ||= asked !== null) || fighting(), 100, 'A');
          check(!asks, 'sin vencer, no pregunta: combate');
          await fight();
          if (check(await bringXY(emu, end, place.script, run), 'vuelve a estar delante') && (await talk())) await answer(false);
          check(free(), 'y ya vencido, sí pregunta');
          continue;
        }
        if (now === 'guardar') await saveGame();
        const saved = emu.saveRam()!;
        const before = progress.all();
        const map = at().mapId;
        together = now === 'pareja';
        if (together) await settle(60);
        if (!(await talk())) continue;
        shot('pregunta');
        check(asked!.trainer === place.trainer && !asked!.leader, `pregunta por el entrenador ${place.trainer}, que no es un líder`);
        await run(300);
        check(asked !== null && !free(), 'espera parado lo que haga falta');
        switch (now) {
          case 'no':
            await answer(false);
            check(free(), 'al decir que no, el mapa queda libre');
            untouched(before);
            await press('X', 90);
            check(!free() && asked === null, 'abrir el menú no saca la pregunta');
            shot('menu');
            await until('se cierra el menú', free, 10, 'B');
            if (await talk()) await answer(false);
            check(free(), 'y se le puede volver a pedir');
            break;
          case 'sin-app':
            app = false;
            await run(150);
            check(free(), 'sin la app, se suelta solo');
            untouched(before);
            break;
          case 'estado': {
            const state = emu.saveState()!;
            await answer(false);
            check(free(), 'se contesta que no');
            emu.loadState(state);
            await run(10);
            check(asked !== null, 'al cargar un estado de antes, vuelve a preguntar');
            await answer(true);
            await fight();
            untouched(before);
            break;
          }
          case 'pareja':
            await answer(true);
            if (!(await until('el combate espera al compañero', () => duel.phase() === 'challenged', 100, null))) break;
            check(true, 'el combate espera al compañero');
            duel.fightAlone();
            await fight();
            untouched(before);
            break;
          case 'perder':
            await answer(true);
            await fight();
            check(at().mapId !== map, `al perder, al Centro Pokémon (${where(position())})`);
            check(
              party().every((m) => m.hp === m.maxHp),
              'con el equipo curado',
            );
            untouched(before);
            break;
          case 'guardar': {
            await answer(true);
            await fight();
            await saveGame();
            const after = emu.saveRam()!;
            const what = compareSaves(saved, after, []).map((c) => c.what);
            const more = what.filter((w) => MORE_THAN_A_BATTLE.test(w));
            check(!more.length, `en la partida guardada solo está lo del combate${more.length ? `: ${more.join(', ')}` : ` (${what.join('; ')})`}`);
            const copy = join(dir, 'guardada.main');
            writeFileSync(copy, after);
            const again = await reopened(rom, copy);
            check(again === `sigue en ${where(position())} con ${party().length}`, `al volver a abrirla, ${again}`);
            break;
          }
          default:
            await answer(true);
            await fight(now === 'hermanos' ? 2 : 1);
            check(at().mapId === map, 'al ganar, sigue en su mapa');
            untouched(before);
            if (now !== 'ganar') break;
            every = 5;
            if (check(await bringXY(emu, end, place.script, run), 'vuelve a estar delante') && (await talk())) {
              await answer(true);
              await fight();
              check(at().mapId === map, 'y otra vez, con el juego acelerado');
            }
        }
      }
    }

    for (const leader of rematchXY.leaders.filter((l) => leaders.includes(l.trainer))) {
      now = `líder ${leader.trainer}`;
      if (!(await goBefore({ ...leader, leader: true }))) continue;
      const before = progress.all();
      if (!(await talk())) continue;
      shot('pregunta');
      check(asked!.leader && asked!.trainer === leader.trainer, 'pregunta por él, como líder');
      await answer(true);
      await fight();
      check(at().mapId === leader.map, 'al ganar, sigue en su gimnasio');
      untouched(before);
    }

    async function saveGame(): Promise<void> {
      const was = emu.saveRam()!;
      await press('X', 120);
      await touch(SAVE, 200);
      for (let i = 0; i < 6; i++) await press('A', 100);
      if (Buffer.compare(was, emu.saveRam()!) === 0) throw new Error('No se ha guardado la partida');
    }
    return right;
  } finally {
    closeGame();
    if (!shots) rmSync(dir, { recursive: true, force: true });
  }
}
