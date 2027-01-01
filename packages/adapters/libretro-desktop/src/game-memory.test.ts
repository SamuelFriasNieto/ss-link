import { expect, test } from 'vitest';
import { type GameMemory, MappedMemory, type MappedAccess } from './game-memory';

const REGION = { name: 'main', base: 0x0010_0000, size: 0x3ff0_0000 };

/** Un juego que solo usa dos zonas de 16 bytes, en 0x08000000 y 0x08001000. El estado del núcleo es la memoria entera. */
function fake({
  frozen = NaN,
  outside,
}: {
  /** Una dirección que se lee, pero en la que el núcleo no deja escribir. */ frozen?: number;
  /** La zona que no va en sus estados. */ outside?: number;
} = {}) {
  const asked: number[][] = [];
  const zones = [0x0800_0000, 0x0800_1000].map((address) => ({ address, bytes: Uint8Array.from({ length: 16 }, (_, i) => i) }));
  const at = (address: number, length: number) => {
    asked.push([address, length]);
    const zone = zones.find((z) => address >= z.address && address + length <= z.address + 16);
    return zone?.bytes.subarray(address - zone.address, address - zone.address + length) ?? null;
  };
  const access: MappedAccess = {
    read: (address, length) => at(address, length)?.slice() ?? null,
    write(address, bytes) {
      const there = at(address, bytes.length);
      if (!there || address === frozen) return false;
      there.set(bytes);
      return true;
    },
    zones: () => zones.map(({ address }) => ({ address, length: 16 })),
    keepOutside() {
      const kept = zones.filter(({ address }) => address === outside).map(({ bytes }) => ({ bytes, copy: bytes.slice() }));
      return () => kept.forEach(({ bytes, copy }) => bytes.set(copy));
    },
  };
  const core = {
    serialize: (): Uint8Array | null => Uint8Array.from(zones.flatMap((z) => [...z.bytes])),
    unserialize: (state: Uint8Array) => (zones.forEach((z, i) => z.address !== outside && z.bytes.set(state.subarray(i * 16, i * 16 + 16))), true),
  };
  const memory: GameMemory = new MappedMemory(core, access, REGION);
  return { asked, core, memory, all: () => zones.map((z) => [...z.bytes]) };
}

test('un trozo en uso se lee con sus direcciones, y uno que toca un hueco es null', () => {
  const { memory } = fake();
  const view = memory.read({ address: 0x0800_0004, length: 4 })!;
  expect(view.u32(0x0800_0004)).toBe(0x07060504);
  expect(view.region).toEqual({ name: 'main', base: 0x0800_0004, size: 4 });
  expect(memory.read({ address: 0x0800_000e, length: 4 })).toBeNull();
});

test('la región entera, con sus huecos, es null, y ni se le pide al emulador', () => {
  const { memory, asked } = fake();
  expect(memory.read()).toBeNull();
  expect(memory.read({ address: 0x4000_0000, length: 4 })).toBeNull();
  expect(memory.read({ address: 0x0800_0000 + 0.5, length: 4 })).toBeNull();
  for (const length of [-4, 0, 1.5, NaN]) expect(memory.read({ address: 0x0800_0000, length }), String(length)).toBeNull();
  expect(asked).toEqual([]);
});

test('lo que ya se ha leído, o que no se podía leer, no se vuelve a pedir hasta que el juego avanza', () => {
  const { memory, asked } = fake();
  const [used, hole] = [
    { address: 0x0800_0004, length: 4 },
    { address: 0x0800_000e, length: 4 },
  ];
  const first = memory.read(used);
  expect(memory.read({ ...used })).toBe(first);
  expect([memory.read(hole), memory.read(hole)]).toEqual([null, null]);
  expect(memory.read({ ...used, length: 2 })!.size).toBe(2); // otro tamaño es otro trozo
  expect(asked).toEqual([
    [0x0800_0004, 4],
    [0x0800_000e, 4],
    [0x0800_0004, 2],
  ]);
  memory.changed();
  expect(memory.read(used)).not.toBe(first);
  expect(asked).toHaveLength(4);
});

test('una lista grande, como la de los personajes de un mapa, tampoco se vuelve a pedir', () => {
  const asked: number[] = [];
  const access = { zones: () => [], write: () => false, read: (_: number, length: number) => (asked.push(length), new Uint8Array(length)) };
  const memory = new MappedMemory({ serialize: () => null, unserialize: () => false }, access, REGION);
  const characters = { address: 0x0800_0000, length: 32 * 0xaa8 };
  expect(memory.read({ ...characters })).toBe(memory.read(characters));
  expect(asked).toEqual([characters.length]);
});

test('después de escribir o de volver a otro momento se lee lo que hay, y quien ya lo tuviera conserva lo suyo', () => {
  const { memory } = fake();
  const part = { address: 0x0800_0000, length: 2 };
  const now = () => [...memory.read(part)!.raw];
  const first = memory.read(part)!;
  const moment = memory.checkpoint()!;
  memory.write(part.address, Uint8Array.of(7, 8));
  expect(now()).toEqual([7, 8]);
  memory.writeCode([{ address: part.address, bytes: Uint8Array.of(9) }]);
  expect(now()).toEqual([9, 8]);
  expect(moment.back()).toBe(true);
  expect(now()).toEqual([0, 1]);
  expect([...first.raw]).toEqual([0, 1]);
});

test('se escribe un trozo en uso y se lee lo escrito; uno que cruza un hueco no escribe nada', () => {
  const { memory, all } = fake();
  expect(memory.write(0x0800_0004, Uint8Array.of(0xa1, 0xa2))).toBe(true);
  expect([...memory.read({ address: 0x0800_0003, length: 4 })!.raw]).toEqual([3, 0xa1, 0xa2, 6]);
  const before = all();
  expect(memory.write(0x0800_000e, Uint8Array.of(1, 2, 3, 4))).toBe(false);
  expect(all()).toEqual(before);
});

test('fuera de la región no se escribe, y ni se le pide al emulador', () => {
  const { memory, asked } = fake();
  for (const address of [0, 0x3fff_ffff, 0x4000_0000, 0x0800_0000 + 0.5, NaN]) {
    expect(memory.write(address, Uint8Array.of(1, 2)), String(address)).toBe(false);
  }
  expect(memory.write(0x0800_0000, new Uint8Array(0))).toBe(false);
  expect(asked).toEqual([]);
});

test('el código se escribe en todos sus trozos o en ninguno', () => {
  const { memory, all } = fake();
  const first = { address: 0x0800_0000, bytes: Uint8Array.of(0xa1) };
  const before = all();
  expect(memory.writeCode([first, { address: 0x0800_000f, bytes: Uint8Array.of(0xb1, 0xb2) }])).toBe(false);
  expect(all()).toEqual(before);
  expect(memory.writeCode([first, { address: 0x0800_1000, bytes: Uint8Array.of(0xb1) }])).toBe(true);
  expect(all().map((zone) => zone[0])).toEqual([0xa1, 0xb1]);
});

test('si el emulador falla a medias, el código queda como estaba, también con trozos que se pisan', () => {
  const { memory, all } = fake({ frozen: 0x0800_1000 });
  const before = all();
  expect(
    memory.writeCode([
      { address: 0x0800_0000, bytes: Uint8Array.of(0xa1, 0xa2) },
      { address: 0x0800_0001, bytes: Uint8Array.of(0xa3) },
      { address: 0x0800_1000, bytes: Uint8Array.of(0xb1) },
    ]),
  ).toBe(false);
  expect(all()).toEqual(before);
});

test('se vuelve atrás con un estado del núcleo, y sin estado no hay a dónde volver', () => {
  const { memory, core, all } = fake();
  const before = all();
  const moment = memory.checkpoint()!;
  memory.write(0x0800_1000, Uint8Array.of(0xff));
  expect(moment.back()).toBe(true);
  expect(all()).toEqual(before);
  core.unserialize = () => false;
  expect(moment.back()).toBe(false);
  core.serialize = () => null;
  expect(memory.checkpoint()).toBeNull();
});

test('volver atrás deshace también lo que un estado del núcleo no guarda, salvo que lo rechace', () => {
  const { core, memory, all } = fake({ outside: 0x0800_1000 });
  const before = all();
  const moment = memory.checkpoint()!;
  memory.write(0x0800_0000, Uint8Array.of(0xff));
  memory.write(0x0800_1000, Uint8Array.of(0xff));
  const changed = all();
  const accept = core.unserialize;
  core.unserialize = () => false;
  expect(moment.back()).toBe(false);
  expect(all()).toEqual(changed);
  core.unserialize = accept;
  expect(moment.back()).toBe(true);
  expect(all()).toEqual(before);
});

test('dice qué zonas usa el juego ahora', () => {
  expect(fake().memory.zones()).toEqual([
    { address: 0x0800_0000, length: 16 },
    { address: 0x0800_1000, length: 16 },
  ]);
});
