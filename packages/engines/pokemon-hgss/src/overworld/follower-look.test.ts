import { describe, expect, test, vi } from 'vitest';
import { CHECKS, fakeFieldOverlay, GET_ID } from '../test/fake-field-overlay';
import { FakeGame, FREE } from '../test/fake-game';
import { runThumb } from '../test/thumb';
import { buildLook, findChecks, FollowerLook, LOOK_SIZE, MARK } from './follower-look';

const BLOCK = 0x023d0f00;

describe('findChecks: las cinco comprobaciones del número 253 en el trozo del mapa (ADR 0049)', () => {
  test('las encuentra, y los cinco saltos van a la misma función', () => {
    const checks = findChecks(fakeFieldOverlay())!;
    expect(checks.map((c) => c.at)).toEqual(CHECKS);
    expect(checks.every((c) => c.game.length === 4)).toBe(true);
  });

  test.each([0, 1, 2])('si la función %i no está, o está dos veces, no se toca nada', (i) => {
    expect(findChecks(fakeFieldOverlay({ broken: i }))).toBeNull();
    expect(findChecks(fakeFieldOverlay({ twice: i }))).toBeNull();
  });
});

describe('buildLook: nuestra función y los saltos a ella', () => {
  const checks = findChecks(fakeFieldOverlay())!;
  const look = buildLook(checks, BLOCK);

  test('el bloque lleva la marca y cabe en su sitio', () => {
    expect(look.block.address).toBe(BLOCK);
    expect(look.block.bytes.length).toBe(LOOK_SIZE);
    expect(new DataView(look.block.bytes.buffer).getUint32(0, true)).toBe(MARK);
  });

  /** Adónde salta el `bl` de esos cuatro bytes, puesto en `at`. */
  const target = (at: number, b: Uint8Array) => {
    const [high, low] = [b[0] | (b[1] << 8), b[2] | (b[3] << 8)];
    return at + 4 + ((((high & 0x7ff) << 21) >> 9) | ((low & 0x7ff) << 1));
  };

  /** Lo que nuestra función dice de un personaje con ese número. */
  const idSeen = (id: number) => {
    const object = 0x022a2000;
    const dv = new DataView(look.block.bytes.buffer);
    const r = new Uint32Array(16);
    r[0] = object;
    r[13] = 0x023ff000;
    const load32 = (a: number) => (a === object + 8 ? id : dv.getUint32(a - BLOCK, true));
    runThumb({ r, load16: (a) => dv.getUint16(a - BLOCK, true), load32, store32: () => {}, calls: new Map() }, target(look.sites[0].address, look.sites[0].bytes));
    return r[0];
  };

  test('los cinco saltos van a nuestra función', () => {
    const to = new Set(look.sites.map(({ address, bytes }) => target(address, bytes)));
    expect(to.size).toBe(1);
    const [only] = to;
    expect(only).toBeGreaterThan(BLOCK);
    expect(only).toBeLessThan(BLOCK + LOOK_SIZE);
    expect(look.sites.map((s) => s.address)).toEqual(CHECKS);
  });

  test('nuestros Pokémon (239 a 245) cuentan como el 253', () => {
    expect([239, 242, 245].map(idSeen)).toEqual([253, 253, 253]);
  });

  test('los demás, con su número de siempre: el juego no nota nada', () => {
    expect([0, 1, 238, 246, 250, 251, 253, 255].map(idSeen)).toEqual([0, 1, 238, 246, 250, 251, 253, 255]);
  });

  test('el juego saltaba a MapObject_GetID', () => {
    expect(checks.map(({ at, game }) => target(at, game))).toEqual(CHECKS.map(() => GET_ID));
  });
});

describe('FollowerLook: lo pone cuando hace falta, y lo vuelve a poner si el juego recarga el trozo', () => {
  const overlay = fakeFieldOverlay();
  const setup = ({ checks = true } = {}) => {
    const game = new FakeGame();
    const load = () => game.ram.set(overlay.code, overlay.base - 0x02000000);
    const look = new FollowerLook({ memory: game.memory, region: 'main', fieldCode: async () => (checks ? overlay : null) });
    const jumpsToUs = () => CHECKS.every((at) => game.r(at) !== new DataView(overlay.code.buffer).getUint32(at - overlay.base, true));
    return { game, load, look, jumpsToUs };
  };
  const ready = () => new Promise((resolve) => setTimeout(resolve, 0));

  test('con el trozo del mapa cargado, lo cambia de una vez y con writeCode: ya se ha ejecutado', async () => {
    const { game, load, look, jumpsToUs } = setup();
    load();
    await ready();
    look.keep();
    expect(game.codeWrites).toBe(1);
    expect(jumpsToUs()).toBe(true);
    look.keep();
    look.keep();
    expect(game.codeWrites).toBe(1);
  });

  test('si el juego lo vuelve a cargar (al volver de un combate), lo cambia otra vez', async () => {
    const { game, load, look, jumpsToUs } = setup();
    load();
    await ready();
    look.keep();
    load();
    look.keep();
    expect(game.codeWrites).toBe(2);
    expect(jumpsToUs()).toBe(true);
  });

  test('sin el trozo del mapa en la memoria, no toca nada', async () => {
    const { game, look } = setup();
    await ready();
    look.keep();
    expect(game.codeWrites).toBe(0);
  });

  test('en una versión sin las comprobaciones, no toca nada', async () => {
    const { game, load, look } = setup({ checks: false });
    load();
    await ready();
    look.keep();
    expect(game.codeWrites).toBe(0);
  });

  test('si su sitio en la memoria libre lo usa otro, no toca nada', async () => {
    const { game, load, look } = setup();
    load();
    await ready();
    for (let a = FREE.from; a < FREE.to; a += 4) game.w(a, 0x12345678);
    look.keep();
    expect(game.codeWrites).toBe(0);
  });

  test('si el emulador no puede, espera antes de volver a probar: cada intento es una pausa', async () => {
    const { game, load, look } = setup();
    load();
    await ready();
    const writeCode = vi.spyOn(game.memory, 'writeCode').mockReturnValue(false);
    for (let i = 0; i < 30; i++) look.keep();
    expect(writeCode).toHaveBeenCalledTimes(1);
    for (let i = 0; i < 60; i++) look.keep();
    expect(writeCode).toHaveBeenCalledTimes(2);
  });

  test('lo de otra versión de la app (en un estado guardado) se pone al día', async () => {
    const { game, load, look, jumpsToUs } = setup();
    load();
    await ready();
    look.keep();
    const at = Array.from({ length: (FREE.to - FREE.from) / 4 }, (_, i) => FREE.from + i * 4).find((a) => game.r(a) === MARK)!;
    game.w(at + 4, 0x46c046c0); // otro código
    look.keep();
    expect(game.codeWrites).toBe(2);
    expect(jumpsToUs()).toBe(true);
  });
});
