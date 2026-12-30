// Los jefes de Pokémon X e Y con escena, dentro del juego (ADR 0053): dado el jefe, su escena ya no salta, él se ha ido y la
// que viene después sí salta. Pone a la copia en el momento que toca y la lleva al sitio cambiando adónde da una puerta. Las
// casillas que hay que pisar se traen alrededor del jugador, con su condición: lo que se mira es si el juego la da por cumplida.
import { isUnavailable } from '@ss-link/core';
import { OVERWORLD, REPEL, STORY } from '@ss-link/family-pokemon';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { bossesXY, progressXY, scenesXY } from '../engines';
import { inputState } from '../headless/input';
import { closeGame, play } from '../n3ds/play';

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
  /** La escena, dado el jefe, acaba con la variable en ese valor. */
  ends?: [variable: number, value: number];
}

const FIGHT: Visit['scene'] = [true, false];
const NEXT: Visit['scene'] = [false, true];
const QUIET: Visit['scene'] = [false, false];

// prettier-ignore
const VISITS: Partial<Record<(typeof bossesXY)[number]['key'], Visit[]>> = {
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

/** La tienda de Pueblo Acuarela, a la que se llega andando desde la Ruta 2, donde están las partidas fijas. */
const ROUTE_2 = 259;
const SHOP_DOOR = { x: 468, y: 531 };

/** True si todo está bien. `only`: esos jefes; sin ninguno, todos. */
export async function scenesInXY(rom: string, sav: string, only: readonly string[], shots: string | null): Promise<boolean> {
  const unknown = only.filter((key) => !Object.hasOwn(VISITS, key));
  if (unknown.length) throw new Error(`Sin escena que probar: ${unknown.join(', ')}. Hay: ${Object.keys(VISITS).join(', ')}`);
  const dir = shots ?? mkdtempSync(join(tmpdir(), 'sslink-escenas-'));
  mkdirSync(dir, { recursive: true });
  let right = true;
  const check = (ok: boolean, what: string) => {
    console.log(`${ok ? 'OK   ' : 'FALLO'} ${what}`);
    right &&= ok;
  };
  try {
    const { cap, emu, onFrame, position, press, run, shot } = await play(rom, readFileSync(sav), dir);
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
    const held = async (buttons: string[], until: () => boolean, most: number) => {
      emu.setInput(inputState(buttons));
      for (let i = 0; i < most && !until(); i++) await run(1);
      emu.setInput(inputState([]));
    };
    /** Hacia dónde mira el jugador: al entrar en un sitio, la puerta le queda detrás. */
    const facing = () => {
      const me = overworld.self();
      return typeof me === 'object' && !isUnavailable(me) ? me.facing.toUpperCase() : 'UP';
    };
    const back = () => ({ UP: 'DOWN', DOWN: 'UP', LEFT: 'RIGHT', RIGHT: 'LEFT' })[facing()]!;
    const at = () => position() ?? { mapId: -1, x: 0, y: 0 };
    await held(['DOWN', 'B'], () => at().mapId !== ROUTE_2, 600);
    await held(['DOWN', 'B'], () => at().y >= SHOP_DOOR.y, 400);
    await held(['RIGHT', 'B'], () => at().x >= SHOP_DOOR.x, 200);
    await run(20);
    const start = emu.saveState();
    if (!start || at().x !== SHOP_DOOR.x || at().y !== SHOP_DOOR.y) throw new Error(`No llega a la tienda de Pueblo Acuarela: ${JSON.stringify(at())}`);

    const goTo = async (map: number): Promise<boolean> => {
      const from = at().mapId;
      if (!game.doorsTo(map)) return false;
      for (let i = 0; i < 6 && at().mapId === from; i++) {
        await held(['DOWN'], () => at().mapId !== from, 14);
        await held(['RIGHT'], () => at().mapId !== from, 20);
        await run(60);
      }
      return at().mapId === map;
    };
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

    for (const boss of bossesXY.filter((b) => VISITS[b.key] && (!only.length || only.includes(b.key)))) {
      for (const [n, visit] of VISITS[boss.key]!.entries()) {
        const people: number[][] = [];
        for (const given of [false, true]) {
          const name = `${boss.key}: ${visit.what}, ${given ? 'dado' : 'sin darlo'}`;
          asked = [];
          emu.loadState(start);
          await run(2);
          progress.put({
            // Como estaría la partida justo antes de vencerlo.
            badges: (boss.ready ?? []).flatMap((c) => ('badge' in c ? [c.badge] : [])),
            vars: (boss.ready ?? []).flatMap((c): [number, number][] => ('var' in c ? [[c.var, c.min]] : [])).concat(visit.vars ?? []),
            set: [...(boss.clear ?? []), ...(boss.exit?.clear ?? [])],
            clear: boss.set,
          });
          if (given) {
            gifts = 0;
            asked = [boss.key];
            await run(5);
            if (gifts !== 1) check(false, `${name}: no se da`);
          }
          const inside = !visit.through || (await goTo(visit.through));
          if (inside && visit.through) {
            await run(120);
            for (let i = 0; i < 4 && at().mapId !== visit.map; i++) {
              await held([back()], () => at().mapId === visit.map, 90);
              await run(at().mapId === visit.map ? 0 : 60);
            }
            if (at().mapId !== visit.map) shot(`${boss.key}-${n + 1}-dentro`);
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
            for (let i = 0; i < 300 && (progress.variable(variable) < value || game.busy()); i++) await press('A', 14, 2);
            check(progress.variable(variable) === value && !(await inScene()), `${name}: la escena acaba bien`);
          }
        }
        const [before, after] = people;
        if (visit.gone && after)
          check(
            visit.gone.every((id) => before.includes(id) && !after.includes(id)),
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
