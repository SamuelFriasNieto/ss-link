// Los jefes de Pokémon X e Y, y de Rubí Omega y Zafiro Alfa, con escena, dentro del juego (ADR 0053): dado el jefe, su escena ya no salta, él se ha ido y la
// que viene después sí salta. Pone a la copia en el momento que toca y la lleva al sitio cambiando adónde da una puerta. Las
// casillas que hay que pisar se traen alrededor del jugador, con su condición: lo que se mira es si el juego la da por cumplida.
import { isUnavailable } from '@ss-link/core';
import { BATTLE, OVERWORLD, REPEL, STORY } from '@ss-link/family-pokemon';
import { programTails } from '@ss-link/system-3ds';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { bossesOf, bossesXY, bringXY, changesIn, lendXY, progressXY, programInXY, rematchXY, scenesXY } from '../engines';
import { closeGame, play } from '../n3ds/play';
import { traveller } from '../n3ds/travel';

interface Visit {
  what: string;
  map: number;
  /** El guion de la casilla que se pisa; sin él, lo que salte al entrar. */
  tile?: number;
  /** Si salta algo sin haber dado al jefe, y dado. */
  scene: [before: boolean, after: boolean];
  /** Lo que la historia ya habría cambiado ahí. */
  vars?: [variable: number, value: number][];
  /** Los que están sin darlo, y dado no. */
  gone?: number[];
  /** Antes se entra en este mapa y se sale por su puerta: es donde espera la escena. */
  through?: number;
  /** La escena, dado el jefe, acaba con la variable en ese valor, o más allá si enlaza con otra. */
  ends?: [variable: number, value: number];
}

const FIGHT: Visit['scene'] = [true, false];
const NEXT: Visit['scene'] = [false, true];
const QUIET: Visit['scene'] = [false, false];

// prettier-ignore
const XY_VISITS: Partial<Record<(typeof bossesXY)[number]['key'], Visit[]>> = {
  'gym-viola': [{ what: 'Alexia, al salir', map: 55, tile: 6, scene: NEXT }],
  'tierno-route-5': [{ what: 'el combate', map: 262, tile: 2, scene: FIGHT }],
  'gym-grant': [{ what: 'el paso a Pueblo Crómlech', map: 268, tile: 1, scene: NEXT }, { what: 'Pueblo Crómlech', map: 21, tile: 1, scene: NEXT }],
  'korrina-geosenge': [{ what: 'el combate', map: 21, tile: 3, scene: FIGHT, gone: [24] }],
  'rival-tower-of-mastery': [{ what: 'el rival', map: 181, scene: QUIET, gone: [1, 2, 3] }],
  'gym-korrina': [{ what: 'la Torre Maestra, para subir', map: 181, tile: 11, scene: NEXT }],
  'rival-coumarine': [{ what: 'el combate', map: 188, tile: 1, scene: FIGHT }],
  'gym-ramos': [
    { what: 'Ciudad Témpera', map: 188, tile: 12, scene: NEXT }, { what: 'el monorraíl', map: 189, tile: 5, scene: NEXT }, { what: 'la Ruta 13', map: 272, tile: 11, scene: NEXT },
  ],
  'aliana-power-plant': [{ what: 'la Central', map: 337, scene: QUIET, gone: [0, 1, 4] }, { what: 'la Ruta 13', map: 272, tile: 12, scene: NEXT }],
  'gym-clemont': [
    { what: 'la plaza, sin pasar por la torre', map: 69, scene: QUIET }, { what: 'la plaza, al salir de la torre', map: 69, through: 77, scene: NEXT, ends: [16581, 4] },
  ],
  'rival-route-14': [{ what: 'el combate', map: 273, scene: FIGHT }, { what: 'los amigos, después', map: 273, tile: 4, scene: [true, true] }],
  'gym-valerie': [
    { what: 'la ciudad, sin pasar por el gimnasio', map: 200, scene: QUIET }, { what: 'la ciudad, al salir del gimnasio', map: 200, through: 203, scene: NEXT, ends: [16547, 2] },
  ],
  'poke-ball-factory': [
    { what: 'el despacho', map: 312, scene: QUIET, gone: [0, 3, 4] }, { what: 'el pasillo', map: 310, tile: 5, scene: NEXT, vars: [[16549, 2]] }, { what: 'la salida', map: 309, scene: NEXT, ends: [16548, 3] },
  ],
  'mable-frost-cavern': [{ what: 'la gruta', map: 316, scene: QUIET, gone: [0, 1, 7] }, { what: 'Pueblo Fresco', map: 278, tile: 6, scene: NEXT }],
  'rival-anistar': [{ what: 'el combate', map: 211, tile: 9, scene: FIGHT }],
  'gym-olympia': [
    { what: 'la ciudad, sin pasar por el gimnasio', map: 211, scene: QUIET }, { what: 'la ciudad, al salir del gimnasio', map: 211, through: 215, scene: NEXT, ends: [16555, 4] },
  ],
  'lysandre-labs': [{ what: 'el combate', map: 96, tile: 1, scene: FIGHT }],
  'celosia-bryony-labs': [{ what: 'el combate', map: 98, tile: 4, scene: FIGHT }],
  'xerosic-labs': [{ what: 'el combate', map: 95, tile: 1, scene: FIGHT }],
  'lysandre-hideout': [{ what: 'el combate', map: 339, tile: 1, scene: FIGHT }],
  'sycamore-couriway': [{ what: 'el combate', map: 38, tile: 1, scene: FIGHT }],
  'friends-route-19': [{ what: 'el combate', map: 281, tile: 1, scene: FIGHT }],
  'gym-wulfric': [
    { what: 'la ciudad, sin pasar por el gimnasio', map: 222, scene: QUIET }, { what: 'la ciudad, al salir del gimnasio', map: 222, through: 226, scene: NEXT, ends: [16565, 3] },
  ],
  'rival-victory-road': [{ what: 'el combate', map: 325, tile: 1, scene: FIGHT }],
};

// prettier-ignore
const ORAS_VISITS: typeof XY_VISITS = {
  // En Pueblo Escaso el rival viene andando desde el sur, y con la casilla traída aquí no llega: el final no se ve.
  'rival-route-103': [
    { what: 'la Ruta 103', map: 25, scene: QUIET, gone: [5] }, { what: 'Pueblo Escaso', map: 7, tile: 7, scene: NEXT },
  ],
  'rival-route-110': [
    { what: 'el combate', map: 33, tile: 2, scene: FIGHT, vars: [[16526, 2]], gone: [7, 8, 9, 10, 11, 12, 13] }, { what: 'los reclutas que se van', map: 33, tile: 1, scene: FIGHT },
  ],
  'wally-mauville': [
    { what: 'el combate', map: 445, tile: 5, scene: FIGHT, vars: [[16527, 2]], gone: [13, 14] }, { what: 'la entrada', map: 445, tile: 2, scene: FIGHT }, { what: 'la casa de Blasco', map: 250, scene: QUIET },
  ],
  'team-meteor-falls': [
    { what: 'el combate', map: 71, tile: 1, scene: FIGHT, gone: [4, 5, 6, 7, 8, 9, 10] }, { what: 'Pueblo Pardal', map: 10, scene: NEXT, ends: [16537, 3] },
  ],
  'team-mt-chimney': [
    { what: 'el comandante y el jefe', map: 83, tile: 4, scene: FIGHT, vars: [[16534, 2]], gone: [0, 1, 2, 3, 10, 11, 12, 13] }, { what: 'los reclutas', map: 83, tile: 1, scene: FIGHT, gone: [4, 5, 6, 7, 8, 9, 15] },
    { what: 'la Senda Ígnea', map: 85, tile: 1, scene: NEXT, ends: [16630, 2] },
  ],
  'team-weather-institute': [
    { what: 'el piso de arriba', map: 393, scene: FIGHT, gone: [0, 2, 3] }, { what: 'el combate', map: 393, tile: 2, scene: FIGHT, vars: [[16522, 1]] }, { what: 'el rival en la Ruta 119', map: 46, tile: 1, scene: NEXT, gone: [8, 9, 10] },
  ],
  'rival-route-119': [{ what: 'el combate', map: 46, tile: 1, scene: FIGHT }],
  'rival-lilycove': [{ what: 'el combate', map: 18, tile: 2, scene: FIGHT, gone: [24, 25] }, { what: 'el combate, por el norte', map: 18, tile: 3, scene: FIGHT }],
  'team-mt-pyre': [
    { what: 'el combate', map: 91, tile: 1, scene: FIGHT, gone: [0, 1, 3, 7] }, { what: 'Ciudad Portual', map: 14, tile: 24, scene: NEXT, ends: [16525, 4] }, { what: 'el puerto de Ciudad Calagua', map: 275, scene: QUIET, gone: [0, 4, 8] },
  ],
  'team-hideout': [{ what: 'los Wailmer de Ciudad Calagua', map: 18, scene: QUIET, gone: [4, 5, 6, 7, 8, 20, 21, 22] }],
  'gym-roxanne': [
    { what: 'la ciudad, sin pasar por el gimnasio', map: 16, scene: QUIET }, { what: 'la ciudad, al salir del gimnasio', map: 16, through: 441, scene: NEXT, ends: [16511, 3] },
  ],
  'gym-brawly': [{ what: 'la Cueva Granito', map: 78, scene: QUIET }],
  'gym-wattson': [{ what: 'Ciudad Malvalona', map: 445, tile: 8, scene: NEXT }],
  'gym-flannery': [
    { what: 'el pueblo, sin pasar por el gimnasio', map: 9, scene: QUIET }, { what: 'el pueblo, al salir del gimnasio', map: 9, through: 429, scene: NEXT, ends: [16519, 2] },
  ],
  'gym-norman': [
    { what: 'la ciudad, sin pasar por el gimnasio', map: 13, scene: QUIET }, { what: 'la ciudad, al salir del gimnasio', map: 13, through: 431, scene: NEXT, ends: [16505, 5] },
  ],
  'gym-winona': [{ what: 'la Ruta 121', map: 50, tile: 1, scene: NEXT }],
  'gym-tate-liza': [
    { what: 'la ciudad, sin pasar por el gimnasio', map: 19, scene: QUIET }, { what: 'la ciudad, al salir del gimnasio', map: 19, through: 443, scene: NEXT, ends: [16550, 2] },
  ],
  'gym-wallace': [{ what: 'la ciudad', map: 20, scene: QUIET }],
  'wally-victory-road': [{ what: 'el combate', map: 127, tile: 1, scene: FIGHT }],
};
/** Una casa de Pueblo Escaso, donde está guardada la partida de Rubí Omega. */
const HOUSE = 228;
/** La guarida, que es otra en cada juego. */
const HIDEOUT = {
  'omega-ruby': { map: 172, variable: 16569, gone: [4, 5, 6, 7, 8] },
  'alpha-sapphire': { map: 95, variable: 16570, gone: [0, 1, 2, 3, 4] },
} as const;
function visitsOf(program: keyof typeof bossesOf, gameId: string): typeof XY_VISITS {
  if (program === 'xy') return XY_VISITS;
  const { map, variable, gone } = HIDEOUT[gameId as keyof typeof HIDEOUT];
  const hideout: Visit[] = [4, 1, 2].map((tile, step) => ({
    what: `la guarida, paso ${step + 1}`,
    map,
    tile,
    scene: FIGHT,
    vars: [[variable, step]],
    gone: [...gone],
  }));
  return { ...ORAS_VISITS, 'team-hideout': [...hideout, ...ORAS_VISITS['team-hideout']!] };
}

const KORRINA = { map: 175, script: 2, badge: 2 };
/** Los líderes de X e Y, con su guion y su sala. Corelia no está en los de la revancha. */
const LEADERS = [...rematchXY.leaders.xy, KORRINA];
const VIOLA = 0;
/** El combate de Lem lo abre una casilla, tras las preguntas de la torre. */
const CLEMONT = { badge: 4, tile: 2, quiz: [16578, 9] } as const;
/** El gimnasio de Ástrid va por raíles, y no se la puede traer: habla con su guion el guía de la entrada, y se anda hasta él. */
const OLYMPIA = { badge: 6, guide: 2 };

/** True si todo está bien. `only`: esos jefes; sin ninguno, todos. */
export async function scenesInXY(rom: string, sav: string, only: readonly string[], shots: string | null): Promise<boolean> {
  const dir = shots ?? mkdtempSync(join(tmpdir(), 'sslink-escenas-'));
  mkdirSync(dir, { recursive: true });
  let right = true;
  const check = (ok: boolean, what: string) => {
    console.log(`${ok ? 'OK   ' : 'FALLO'} ${what}`);
    right &&= ok;
  };
  try {
    const opened = await play(rom, readFileSync(sav), dir);
    const { cap, emu, gameId, onFrame, press, run, shot } = opened;
    const program = programInXY(emu);
    const VISITS = visitsOf(program, gameId);
    const unknown = only.filter((key) => !Object.hasOwn(VISITS, key));
    if (unknown.length) throw new Error(`Sin escena que probar: ${unknown.join(', ')}. Hay: ${Object.keys(VISITS).join(', ')}`);
    const [story, repel, overworld] = [cap.get(STORY), cap.get(REPEL), cap.get(OVERWORLD)];
    if (isUnavailable(story)) throw new Error(story.reason);
    if (isUnavailable(repel)) throw new Error(repel.reason);
    if (isUnavailable(overworld)) throw new Error(overworld.reason);
    /** Lo que se le pide al motor en cada fotograma, como la app. */
    let asked: string[] = [];
    let gifts = 0;
    onFrame(() => {
      repel.apply('all'); // que no salga un salvaje por el camino
      gifts += story.catchUp(asked).length;
    });
    // El motor lee de la ROM lo que necesita, y aquí el juego avanza casi sin soltar el hilo.
    for (let i = 0; i < 20; i++) {
      await run(1);
      await new Promise((done) => setTimeout(done, 20));
    }
    const [game, progress] = [scenesXY(emu), progressXY(emu)];
    const { at, goTo, held, toShop } = traveller(opened);
    /** Hacia dónde mira el jugador: al entrar en un sitio, la puerta le queda detrás. */
    const facing = () => {
      const me = overworld.self();
      return typeof me === 'object' && !isUnavailable(me) ? me.facing.toUpperCase() : 'UP';
    };
    const back = () => ({ UP: 'DOWN', DOWN: 'UP', LEFT: 'RIGHT', RIGHT: 'LEFT' })[facing()]!;
    await toShop();
    const start = emu.saveState()!;
    const battles = cap.get(BATTLE);
    const fighting = () => !isUnavailable(battles) && !isUnavailable(battles.read());
    const end = (await programTails(opened.rom))!.code.from;
    /** Espera a que el juego deje mover al jugador. Si no lo hace, es una escena. */
    const inScene = async (): Promise<boolean> => {
      let free = 0;
      for (let i = 0; i < 400; i++) {
        await run(1);
        free = game.busy() ? 0 : free + 1;
        if (free >= 40) return false;
      }
      return true;
    };

    /** Como estaría la partida justo antes de vencerlo. */
    const before = (boss: (typeof bossesXY)[number], vars: readonly (readonly [number, number])[] = []) => ({
      badges: (boss.ready ?? []).flatMap((c) => ('badge' in c ? [c.badge] : [])),
      vars: [
        ...(boss.ready ?? []).flatMap((c): [number, number][] => ('var' in c ? [[c.var, c.min]] : [])),
        ...vars.map(([id, value]): [number, number] => [id, value]),
      ],
      set: [
        ...(boss.ready ?? []).flatMap((c) => ('flag' in c ? [c.flag] : [])),
        ...changesIn(gameId, [boss]).flatMap((c) => c.clear ?? []),
        ...(boss.exit?.clear ?? []),
      ],
      clear: changesIn(gameId, [boss]).flatMap((c) => c.set ?? []),
      items: (boss.ready ?? []).flatMap((c) => ('item' in c ? [c.item] : [])),
    });
    /**
     * Los dos en el gimnasio y gana uno (ADR 0053): al otro le llega allí mismo, y el líder ya no lucha con él. `given` a false: sin
     * pareja, sí lucha.
     */
    const besideLeader = async (boss: (typeof bossesXY)[number], leader: (typeof LEADERS)[number], given: boolean): Promise<void> => {
      const name = `${boss.key}: en su gimnasio, ${given ? 'dado' : 'sin darlo'}`;
      const clemont = leader.badge === CLEMONT.badge;
      asked = [];
      emu.loadState(start);
      await run(2);
      progress.put(before(boss, clemont ? [CLEMONT.quiz] : []));
      if (!(await goTo(leader.map))) return check(false, `${name}: no llega (${JSON.stringify(at())})`);
      await run(100);
      for (let i = 0; i < 10 && (await inScene()); i++);
      if (given) {
        gifts = 0;
        asked = [boss.key];
        await run(5);
        const waiting = story.pending!();
        check(gifts === 1 && !isUnavailable(waiting) && !waiting.length, `${name}: le llega allí mismo, y no queda nada a medias`);
      }
      if (clemont && !given) {
        if (!game.bringTile(CLEMONT.tile)) check(false, `${name}: no está la casilla`);
        await press('UP', 10, 20);
      } else {
        let here: boolean;
        if (leader.badge === OLYMPIA.badge) {
          await held(['UP'], () => false, 30);
          await held(['LEFT'], () => false, 40);
          here = lendXY(emu, OLYMPIA.guide, leader.script);
        } else {
          // Lejos de la cuerda por la que se entra a la sala de Violeta: la A sería para ella.
          if (leader.badge === VIOLA) await held(['UP'], () => false, 40);
          await run(20);
          here = await bringXY(emu, end, leader.script, run);
        }
        if (!here) check(false, `${name}: el líder no está (${JSON.stringify(at())})`);
        await press('A', 40);
      }
      // Corelia, con su medalla, ya no dice nada: el juego se la lleva al vencerla, y aquí sigue hasta salir.
      if (!given || leader.badge !== KORRINA.badge) check(game.busy(), `${name}: habla con él`);
      shot(`${boss.key}-lider-${given ? 'dado' : 'sin-dar'}`);
      // Ya dado, con la B, para no volver a hablarle.
      let quiet = 0;
      for (let i = 0; i < 60 && !fighting() && quiet < 3; i++) {
        await press(given ? 'B' : 'A', 26, 4);
        quiet = game.busy() ? 0 : quiet + 1;
      }
      shot(`${boss.key}-lider-${given ? 'dado' : 'sin-dar'}-despues`);
      if (given) check(!fighting() && !game.busy() && at().mapId === leader.map, `${name}: no hay combate, y el jugador queda libre`);
      // Violeta, Lino, Amaro y Édel colocan antes a los dos en su sitio, y traídos aquí no llegan: la escena no acaba, y el combate no se ve.
      else check(fighting() || quiet === 0, `${name}: ${fighting() ? 'empieza el combate' : 'empieza la escena del combate'}`);
      if (!given) return;
      // Sale por su puerta, si la tiene: la torre y Novarte se dejan de otra forma.
      const door = VISITS[boss.key]!.find((v) => v.through === leader.map);
      if (!door) return;
      for (let i = 0; i < 4 && at().mapId !== door.map; i++) {
        await held(['DOWN'], () => at().mapId === door.map, 150);
        await run(at().mapId === door.map ? 0 : 60);
      }
      check(at().mapId === door.map && (await inScene()), `${name}: al salir, salta la escena de ${door.what}`);
      shot(`${boss.key}-lider-sale`);
    };

    for (const boss of (bossesOf[program] as typeof bossesXY).filter((b) => VISITS[b.key] && (!only.length || only.includes(b.key)))) {
      const leader = program === 'xy' && boss.badge && LEADERS.find((l) => l.badge === boss.badge!.bit);
      if (leader) for (const given of [false, true]) await besideLeader(boss, leader, given);
      for (const [n, visit] of VISITS[boss.key]!.entries()) {
        const people: number[][] = [];
        for (const given of [false, true]) {
          const name = `${boss.key}: ${visit.what}, ${given ? 'dado' : 'sin darlo'}`;
          asked = [];
          emu.loadState(start);
          await run(2);
          progress.put(before(boss, visit.vars));
          // Si donde está guardada no se da, se da dentro de una casa de al lado, y se sale de ella.
          const house = given && boss.awayFrom.includes(at().mapId);
          if (house && !(await goTo(HOUSE))) check(false, `${name}: no entra en la casa`);
          if (given) {
            if (house) await run(60);
            gifts = 0;
            asked = [boss.key];
            await run(5);
            if (gifts !== 1) check(false, `${name}: no se da`);
          }
          const leave = async () => {
            for (let i = 0; i < 4 && at().mapId !== visit.map; i++) {
              await held([back()], () => at().mapId === visit.map, 90);
              await run(at().mapId === visit.map ? 0 : 60);
            }
          };
          const inside = !visit.through || (await goTo(visit.through));
          if (inside && visit.through) {
            await run(120);
            // Petra saluda al que entra por primera vez.
            for (let i = 0; i < 20 && (await inScene()); i++) for (let n = 0; n < 8; n++) await press('A', 14, 2);
            await leave();
            if (at().mapId !== visit.map) shot(`${boss.key}-${n + 1}-dentro`);
          } else if (house) {
            game.doorsTo(visit.map);
            await leave();
          } else if (inside) await goTo(visit.map);
          if (at().mapId !== visit.map) {
            check(false, `${name}: no llega (${JSON.stringify(at())})`);
            continue;
          }
          let scene = await inScene();
          const ahead = facing();
          people.push(game.people());
          if (!given && !scene && boss.awayFrom.includes(visit.map)) {
            gifts = 0;
            asked = [boss.key];
            await run(5);
            asked = [];
            check(gifts === 0, `${boss.key}: estando ya en ${visit.what}, no se da`);
          }
          if (visit.tile !== undefined && !scene) {
            // Lejos de la puerta: suele haber escalones, y una casilla solo vale a su altura.
            await held([ahead], () => false, 30);
            await run(20);
            for (const way of [ahead, 'LEFT', 'RIGHT', ahead]) {
              if (scene) break;
              if (!game.bringTile(visit.tile)) check(false, `${name}: no está la casilla (${JSON.stringify(at())})`);
              await press(way, 10, 20);
              scene = await inScene();
            }
          }
          shot(`${boss.key}-${n + 1}-${given ? 'dado' : 'sin-dar'}`);
          const expected = visit.scene[given ? 1 : 0];
          check(scene === expected, `${name}: ${expected ? 'salta la escena' : 'no salta nada'}`);
          if (given && visit.ends) {
            const [variable, value] = visit.ends;
            let over = false;
            for (let i = 0; i < 1500 && !over; i++) {
              await press('A', 14, 2);
              over = progress.variable(variable) >= value && !game.busy() && !(await inScene());
            }
            shot(`${boss.key}-${n + 1}-acaba`);
            check(over, `${name}: la escena acaba bien (en ${progress.variable(variable)}, ${JSON.stringify(at())})`);
          }
        }
        const [were, are] = people;
        if (visit.gone && are)
          check(
            visit.gone.every((id) => were.includes(id) && !are.includes(id)),
            `${boss.key}: ${visit.what}: se van los que tienen que irse`,
          );
      }
    }
    return right;
  } finally {
    closeGame();
    if (!shots) rmSync(dir, { recursive: true, force: true });
  }
}
