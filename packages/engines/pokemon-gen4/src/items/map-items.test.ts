import { isUnavailable, type RomReader } from '@ss-link/core';
import { ARM9_PREFIX, narcFile, ndsRom, withArm9 } from '@ss-link/system-nds/testing';
import { describe, expect, test, vi } from 'vitest';
import { dataFor, type Program, type StoryProgram } from '../game';
import { flagsAt } from '../story/story';
import { mapItemsOf } from './map-items';
import { texts } from '../texts';

const LOAD = 0x02000000;
const TABLE_AT = 0x80;
const [POTION, ETHER, NUGGET, CHARM] = [17, 38, 92, 217];
const u16s = (...values: number[]) => new Uint8Array(Uint16Array.from(values.map((v) => v & 0xffff)).buffer);
const join = (...parts: Uint8Array[]) => Uint8Array.from(parts.flatMap((p) => [...p]));

/** El código principal: la función de las cabeceras de mapa, las cabeceras y, detrás, la tabla de ocultos. */
function codeWith(game: Program, headers: Record<number, { events: number; scripts: number }>, hidden: [item: number, count: number, index: number][]) {
  const hiddenAt = TABLE_AT + game.maps! * 24 + 8;
  const body = new Uint8Array(hiddenAt + (hidden.length + 1) * 8);
  const dv = new DataView(body.buffer);
  [0xb508, 0xf7ff, 0xff00, 0x2118, 0x4341, 0x4803, 0x1840, 0x8a40, 0x0600, 0x0e00, 0xbd08, 0x46c0].forEach((h, i) => dv.setUint16(0x40 + i * 2, h, true));
  dv.setUint32(0x40 + 24, LOAD + ARM9_PREFIX + TABLE_AT, true);
  for (const [map, { events, scripts }] of Object.entries(headers)) {
    dv.setUint16(TABLE_AT + Number(map) * 24 + 16, events, true);
    dv.setUint16(TABLE_AT + Number(map) * 24 + game.mapItems!.scriptsColumn, scripts, true);
  }
  hidden.forEach(([item, count, index], i) => {
    dv.setUint16(hiddenAt + i * 8, item, true);
    body[hiddenAt + i * 8 + 2] = count;
    dv.setUint16(hiddenAt + i * 8 + 6, index, true);
  });
  return body;
}

interface Person {
  script: number;
  flag?: number;
  x: number;
  y: number;
}
function events(signs: { script: number; x: number; y: number }[], people: Person[]) {
  const count = (n: number) => u16s(n, 0);
  return join(
    count(signs.length),
    ...signs.map((s) => u16s(s.script, 0, s.x, 0, s.y, 0, 0, 0, 0, 0)),
    count(people.length),
    ...people.map((p, i) => u16s(i, 87, 0, 0, p.flag ?? 0, p.script, 0, 0, 0, 0, 0, 0, p.x, p.y, 0, 0)),
    count(0),
    count(0),
  );
}

/** Un archivo de guiones: dónde empieza cada uno, desde detrás de su propio número, y el final de la lista. */
function scripts(...bodies: Uint8Array[]) {
  const head = new Uint8Array(bodies.length * 4 + 2);
  const dv = new DataView(head.buffer);
  let at = head.length;
  bodies.forEach((b, i) => {
    dv.setUint32(i * 4, at - (i * 4 + 4), true);
    at += b.length;
  });
  dv.setUint16(bodies.length * 4, 0xfd13, true);
  return join(head, ...bodies);
}

const END = 2;
const SET_FLAG = 30;
const CALL_STD = 20;

describe.each([
  ['HG/SS', 'soul-silver', 800],
  ['Platino', 'platinum', 730],
  ['Diamante', 'diamond', 730],
  ['Perla', 'pearl', 730],
] as const)('%s', (_name, id, hiddenBase) => {
  const game = dataFor(id) as StoryProgram;
  const data = game.mapItems!;
  const [give, silent] = data.give;
  const vars = (item: number, count: number) => u16s(data.setVar, 0x8004, item, data.setVar, 0x8005, count);
  const fits = u16s(data.hasSpace, 0x8004, 0x8005, 0x800c);
  /** Si no cabe, se va: compara y salta. */
  const orLeave = join(u16s(17, 0x800c, 0, 28), Uint8Array.from([1, 0, 0, 0, 0]));
  const MAP = 35;
  const HIDDEN = Array.from({ length: 80 }, (_, i): [number, number, number] => [i === 7 ? NUGGET : POTION, i === 7 ? 2 : 1, i]);

  function setup({
    eventsFile,
    elsewhere = new Uint8Array(4),
    everywhere = 0,
    hidden = HIDDEN,
    mapScripts = scripts(u16s(END)) as Uint8Array,
    ground = [] as Uint8Array[],
    flags = [] as number[],
    map = MAP,
  }: {
    eventsFile: Uint8Array;
    elsewhere?: Uint8Array;
    everywhere?: number;
    hidden?: typeof HIDDEN;
    mapScripts?: Uint8Array;
    ground?: Uint8Array[];
    flags?: number[];
    map?: number;
  }) {
    const files = Array.from({ length: data.groundScripts + 1 }, () => new Uint8Array(4));
    files[3] = Uint8Array.from(mapScripts);
    files[data.groundScripts] = scripts(...ground);
    const bytes = withArm9(
      ndsRom({
        [data.events]: narcFile([new Uint8Array(4), eventsFile, elsewhere, ...Array.from({ length: everywhere }, () => Uint8Array.from(events([], [])))]),
        [data.scripts]: narcFile(files),
      }),
      codeWith(
        game,
        {
          [MAP]: { events: 1, scripts: 3 },
          77: { events: 2, scripts: 0 },
          ...Object.fromEntries(Array.from({ length: everywhere }, (_, i) => [100 + i, { events: 3 + i, scripts: 0 }])),
        },
        hidden,
      ),
      { load: LOAD },
    );
    const state = { map: map as number | null, broken: false, reads: 0, flags: new Set(flags) };
    const rom: RomReader = {
      read: async (offset, length) => {
        state.reads++;
        if (state.broken) throw new Error('ocupada');
        return bytes.slice(offset, offset + length);
      },
    };
    const BLOCK = 0x02200000;
    const cap = mapItemsOf(game, {
      texts: texts.es,
      rom,
      map: () => state.map,
      block: () => BLOCK,
      read(address, length) {
        expect(address).toBe(BLOCK + flagsAt(game));
        const out = new Uint8Array(length);
        for (const f of state.flags) out[f >> 3] |= 1 << (f & 7);
        return out;
      },
    })!;
    const here = async () => {
      await vi.waitFor(() => expect(isUnavailable(cap.here())).toBe(false));
      return cap.here();
    };
    return { cap, here, state };
  }

  test('los del suelo: el objeto, del guion compartido; la marca y la casilla, del personaje', async () => {
    const ground = [POTION, ETHER].map((item, i) => join(u16s(data.setVar, 0x8008, item, data.setVar, 0x8009, i + 1), u16s(END)));
    const { here } = setup({
      eventsFile: events(
        [],
        [
          { script: 7001, flag: 1000, x: 40, y: 12 },
          { script: 7000, flag: 1001, x: 3, y: 4 },
          { script: 1, x: 9, y: 9 },
        ],
      ),
      ground,
      flags: [1001],
    });
    expect(await here()).toEqual([
      { kind: 'ball', item: ETHER, count: 2, taken: false, x: 40, y: 12 },
      { kind: 'ball', item: POTION, count: 1, taken: true, x: 3, y: 4 },
    ]);
  });

  test('los ocultos: el objeto, de la tabla del código, y la marca, por su número', async () => {
    const { here, state } = setup({
      eventsFile: events(
        [
          { script: 8007, x: 5, y: 6 },
          { script: 2, x: 1, y: 1 },
        ],
        [],
      ),
    });
    expect(await here()).toEqual([{ kind: 'hidden', item: NUGGET, count: 2, taken: false, x: 5, y: 6 }]);
    state.flags.add(hiddenBase + 7);
    expect(await here()).toMatchObject([{ taken: true }]);
  });

  test('los regalos: quien tiene el guion que lo da, con la marca detrás de darlo', async () => {
    const { here } = setup({
      eventsFile: events([], [{ script: 2, x: 20, y: 30 }]),
      mapScripts: scripts(u16s(END), join(vars(CHARM, 1), fits, orLeave, u16s(CALL_STD, give, SET_FLAG, 210, END))),
      flags: [210],
    });
    expect(await here()).toEqual([{ kind: 'gift', item: CHARM, count: 1, taken: true, x: 20, y: 30 }]);
  });

  test('con la marca delante de darlo, sin comprobar si cabe, y sin nadie que lo dé', async () => {
    const { here } = setup({
      eventsFile: events([], []),
      mapScripts: scripts(join(vars(CHARM, 1), u16s(SET_FLAG, 211, SET_FLAG, 212, CALL_STD, silent, SET_FLAG, 900, END))),
      flags: [211],
    });
    expect(await here()).toEqual([{ kind: 'gift', item: CHARM, count: 1, taken: true, x: null, y: null }]);
  });

  test('no son regalos: sin marca, un premio al azar (salta en vez de dar), ni con la marca en otro guion', async () => {
    const { here } = setup({
      eventsFile: events([], []),
      mapScripts: scripts(
        join(vars(POTION, 1), u16s(CALL_STD, give, END)),
        join(vars(ETHER, 1), u16s(22, 0x40, 0), u16s(CALL_STD, give, SET_FLAG, 300, END)),
        u16s(SET_FLAG, 301, END),
      ),
    });
    expect(await here()).toEqual([]);
  });

  test('el mismo regalo por dos caminos del guion sale una vez, cogido con cualquiera de sus marcas', async () => {
    const path = (flag: number) => join(vars(CHARM, 1), u16s(CALL_STD, give, SET_FLAG, flag, END));
    const { here } = setup({
      eventsFile: events([], [{ script: 1, x: 7, y: 8 }]),
      mapScripts: scripts(join(path(128), path(431))),
      flags: [431],
    });
    expect(await here()).toEqual([{ kind: 'gift', item: CHARM, count: 1, taken: true, x: 7, y: 8 }]);
  });

  // La Master Ball de Pueblo Primavera salía cogida en una partida recién empezada: la primera marca que pone la escena es
  // la que esconde a un personaje, y el juego la trae puesta.
  test('una marca que esconde a un personaje, de este mapa o de otro, no dice que el regalo esté dado', async () => {
    const { here } = setup({
      eventsFile: events([], [{ script: 9, flag: 422, x: 1, y: 1 }]),
      elsewhere: events([], [{ script: 9, flag: 712, x: 1, y: 1 }]),
      mapScripts: scripts(
        join(vars(CHARM, 1), u16s(CALL_STD, give, SET_FLAG, 422, SET_FLAG, 712, SET_FLAG, 332, END)),
        join(vars(NUGGET, 1), u16s(CALL_STD, give, SET_FLAG, 422, END)),
      ),
      flags: [422, 712],
    });
    expect(await here()).toEqual([{ kind: 'gift', item: CHARM, count: 1, taken: false, x: null, y: null }]);
  });

  test('si entre la marca del regalo y darlo hay una que esconde a un personaje, vale la del regalo', async () => {
    const { here } = setup({
      eventsFile: events([], [{ script: 1, flag: 607, x: 4, y: 5 }]),
      mapScripts: scripts(join(vars(CHARM, 1), u16s(SET_FLAG, 315, SET_FLAG, 607, CALL_STD, give, END))),
      flags: [315],
    });
    expect(await here()).toEqual([{ kind: 'gift', item: CHARM, count: 1, taken: true, x: 4, y: 5 }]);
  });

  // En la app cada lectura espera a que el motor acabe su fotograma: una por mapa eran más de tres segundos.
  test('los eventos de todos los mapas se leen de una vez', async () => {
    const count = async (maps: number) => {
      const { here, state } = setup({ eventsFile: events([], []), everywhere: maps });
      await here();
      return state.reads;
    };
    expect(await count(200)).toBe(await count(0));
  });

  test('sin la tabla de ocultos (una ROM modificada) no se dice que no hay nada: no disponible', async () => {
    const { cap } = setup({ eventsFile: events([{ script: 8007, x: 5, y: 6 }], []), hidden: HIDDEN.slice(0, 5) });
    await vi.waitFor(() => expect(cap.here()).toMatchObject({ reason: 'No se pueden leer los objetos de este mapa' }));
  });

  test('lo que cuadre por casualidad detrás de la tabla no pisa a un oculto', async () => {
    const { here } = setup({ eventsFile: events([{ script: 8007, x: 5, y: 6 }], []), hidden: [...HIDDEN, [ETHER, 9, 7]] });
    expect(await here()).toMatchObject([{ item: NUGGET, count: 2 }]);
  });

  test('un mapa sin nada, lista vacía; sin mapa en marcha, no disponible', async () => {
    const { here, state, cap } = setup({ eventsFile: events([], []) });
    expect(await here()).toEqual([]);
    state.map = null;
    expect(isUnavailable(cap.here())).toBe(true);
  });

  test('unos eventos cortados no se inventan: no disponible', async () => {
    const { cap } = setup({ eventsFile: events([], [{ script: 7000, x: 1, y: 1 }]).slice(0, 20) });
    cap.here();
    await new Promise((r) => setTimeout(r, 20));
    expect(isUnavailable(cap.here())).toBe(true);
  });

  test('si la ROM no se deja leer una vez, se vuelve a pedir', async () => {
    const { cap, here, state } = setup({ eventsFile: events([{ script: 8007, x: 5, y: 6 }], []) });
    state.broken = true;
    expect(isUnavailable(cap.here())).toBe(true);
    await new Promise((r) => setTimeout(r, 0));
    state.broken = false;
    expect(await here()).toHaveLength(1);
  });
});

test('un programa sin esos datos no la ofrece', () => {
  expect(
    mapItemsOf(
      { ...dataFor('platinum'), mapItems: undefined },
      { texts: texts.es, rom: { read: async () => new Uint8Array() }, map: () => 1, block: () => 1, read: () => null },
    ),
  ).toBeNull();
});
