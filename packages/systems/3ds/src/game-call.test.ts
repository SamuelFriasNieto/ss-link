import { beforeEach, describe, expect, test } from 'vitest';
import { callTo } from './arm-asm';
import { CALLER_SIZE, GameCaller } from './game-call';
import { BLOCK, FakeLoop, SITE, STEP } from './test/fake-loop';

const FUNC = 0x0012f76c;
const PLACE = { site: SITE, to: STEP, block: BLOCK };

let game: FakeLoop;
let caller: GameCaller;
let got: number[][];
beforeEach(() => {
  game = new FakeLoop();
  caller = new GameCaller(game.memory, 'main', PLACE);
  got = [];
  game.calls.set(FUNC, (r) => {
    got.push([...r.subarray(0, 4), ...[0, 4, 8, 12].map((o) => game.memory.u32(r[13] + o))]);
    return 42;
  });
});
/** Todo lo que hay en nuestro sitio y en el salto, para volver a ello como con un estado guardado. */
const save = () => {
  const [block, site] = [BLOCK, SITE].map((address, i) => ({ address, bytes: game.memory.read('main', { address, length: i ? 4 : CALLER_SIZE })!.raw }));
  return () => [block, site].forEach((p) => game.memory.put(p.address, p.bytes));
};

describe('GameCaller', () => {
  test('cabe en lo que sobra del código de X e Y', () => {
    expect(CALLER_SIZE).toBeLessThanOrEqual(0x53c000 - 0x53bedc);
  });

  test('el juego llama a la función con sus ocho datos, una vez, y sigue con lo suyo', () => {
    expect(caller.start({ func: FUNC, args: [1, 2, 3, 4, 5, 6, 7, -1] })).toBe(true);
    expect([caller.running(), caller.result()]).toEqual([true, null]);
    game.turn();
    expect([caller.running(), caller.result(), got]).toEqual([false, 42, [[1, 2, 3, 4, 5, 6, 7, 0xffffffff]]]);
    game.turn();
    expect(got).toHaveLength(1);
    expect(game.steps).toEqual([
      [7, 2, 3, 4],
      [7, 2, 3, 4],
    ]); // con sus propios datos, haya llamada o no
  });

  test('una detrás de otra; con una a medias no se pide otra, ni desde otro sitio de la app', () => {
    const other = new GameCaller(game.memory, 'main', PLACE);
    caller.start({ func: FUNC, args: [1] });
    expect([caller.start({ func: FUNC, args: [2] }), other.start({ func: FUNC, args: [2] })]).toEqual([false, false]);
    game.turn();
    expect(other.start({ func: FUNC, args: [2] })).toBe(true);
    expect([caller.running(), caller.result()]).toEqual([false, null]); // el buzón ya es del otro
    game.turn();
    expect([other.result(), got.map((g) => g[0])]).toEqual([42, [1, 2]]);
  });

  test('con más datos de los que caben, falla', () => {
    expect(() => caller.start({ func: FUNC, args: Array(9).fill(0) })).toThrow(/8 datos/);
  });

  test('si no se cumple la condición no se llama, y contesta 0', () => {
    const at = BLOCK - 0x100;
    game.memory.w32(at, 5);
    caller.start({ func: FUNC, args: [], onlyIf: { address: at, value: 5 } });
    game.turn();
    expect(caller.result()).toBe(42);
    caller.start({ func: FUNC, args: [], onlyIf: { address: at, value: 5 } });
    game.memory.w32(at, 6);
    game.turn();
    expect([caller.result(), got.length]).toEqual([0, 1]);
  });

  test('pedida en cualquier punto de una vuelta, se hace una vez', () => {
    caller.start({ func: FUNC, args: [] });
    game.turn();
    let reads = 0;
    game.turn(() => void reads++);
    for (let at = 1; at <= reads; at++) {
      got = [];
      let n = 0;
      game.turn(() => void (++n === at && expect(caller.start({ func: FUNC, args: [at] })).toBe(true)));
      game.turn();
      game.turn();
      expect([at, got.map((g) => g[0]), caller.result()]).toEqual([at, [at], 42]);
    }
  });

  test('si el juego no es el esperado, o el sitio está ocupado o no existe, no se toca nada', () => {
    game.memory.w32(BLOCK + 0x20, 1);
    game.memory.writes = 0;
    expect([caller.start({ func: FUNC, args: [] }), game.memory.writes]).toEqual([false, 0]);
    game = new FakeLoop();
    game.memory.put(SITE, callTo(SITE, STEP + 4));
    caller = new GameCaller(game.memory, 'main', PLACE);
    expect([caller.start({ func: FUNC, args: [] }), game.memory.writes]).toEqual([false, 0]);
    expect(new GameCaller(game.memory, 'main', { ...PLACE, block: 0x00700000 }).start({ func: FUNC, args: [] })).toBe(false);
  });

  test('un estado de antes de poner lo nuestro: la llamada se pierde, y se puede pedir otra', () => {
    const clean = save();
    caller.start({ func: FUNC, args: [1] });
    clean();
    expect([caller.running(), caller.result()]).toEqual([false, null]);
    game.turn();
    expect(got).toEqual([]);
    expect(caller.start({ func: FUNC, args: [2] })).toBe(true);
    game.turn();
    expect([caller.result(), got.map((g) => g[0])]).toEqual([42, [2]]);
  });

  test('un estado con una llamada pedida la termina, también con la app recién abierta', () => {
    caller.start({ func: FUNC, args: [1] });
    const pending = save();
    game.turn();
    pending();
    caller = new GameCaller(game.memory, 'main', PLACE);
    expect([caller.start({ func: FUNC, args: [2] }), caller.running()]).toEqual([false, false]);
    game.turn();
    expect(caller.start({ func: FUNC, args: [2] })).toBe(true);
    game.turn();
    expect([caller.result(), got.map((g) => g[0])]).toEqual([42, [1, 1, 2]]);
  });
});
