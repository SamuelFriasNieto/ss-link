import { beforeEach, expect, test } from 'vitest';
import { assemble, callTo } from './arm-asm';
import { ArmFinder, fingerprint } from './arm-finder';
import { CodeHooks, type Hooks } from './code-hooks';
import { loadedModules, moduleSegment } from './modules';
import { GappyMemory, putModules, runArm } from './testing';

const [POINTER, HERE, THERE, BLOCK] = [0x005d0e88, 0x006a5000, 0x006c8000, 0x0053bf00];
const MARK = 0x4b4c5353;
const DATA = { mark: MARK, at: 4, size: 4 };
const [ON, OFF] = [Uint8Array.of(5, 0, 0, 0), new Uint8Array(4)];
// La función que llama a otra, y esa otra: el salto entre las dos es lo que se cambia.
const CALLER = fingerprint('e92d4010 eb...... e8bd8010');
const CALLED = fingerprint('e2800001 e12fff1e');
const GAME = 'push {r4, lr}\nbl called\npop {r4, pc}\nnop\ncalled:\nadd r0, r0, #1\nbx lr';

/** Nuestro código: suma el dato y sigue con lo del juego. */
function hooks(finder: ArmFinder, extra = ''): Hooks | null {
  const [caller, called] = [finder.only(CALLER), finder.only(CALLED)];
  if (caller === null || called === null) return null;
  const { bytes } = assemble(`ldr r1, =data\nldr r1, [r1]\nadd r0, r0, r1\n${extra}\nb called`, BLOCK + 8, { data: BLOCK + 4, called });
  const block = new Uint8Array(8 + bytes.length);
  new DataView(block.buffer).setUint32(0, MARK, true);
  block.set(bytes, 8);
  return { block: { address: BLOCK, bytes: block }, sites: [{ address: caller + 4, game: callTo(caller + 4, called), ours: callTo(caller + 4, BLOCK + 8) }] };
}

let memory: GappyMemory;
let code: CodeHooks;
let searches: number;
const load = (at: number) => {
  memory.unmap(HERE, 0x40000);
  putModules(memory, POINTER, [{ name: 'DllField', at, code: 0x100 }]);
  memory.put(at + 0x180, assemble(GAME, at + 0x180).bytes);
};
const unload = () => (memory.unmap(HERE, 0x40000), putModules(memory, POINTER, []));
const keep = (extra?: string) => {
  const at = loadedModules(memory, 'main', POINTER).get('DllField');
  const part = at === undefined ? null : moduleSegment(memory, 'main', at, 'code');
  return code.keep(part, (view) => (searches++, hooks(new ArmFinder(view), extra)), ON);
};
/** Lo que contesta la función del juego con ese dato. */
const call = (at: number, value: number) => {
  const r = new Uint32Array(16);
  [r[0], r[13]] = [value, 0x0fff0000];
  runArm({ r, load32: (a) => memory.u32(a), store32: memory.w32, calls: new Map() }, at + 0x180);
  return r[0];
};

beforeEach(() => {
  memory = new GappyMemory();
  memory.put(BLOCK, new Uint8Array(0x100));
  memory.put(0x0ffef000, new Uint8Array(0x1000)); // la pila
  code = new CodeHooks(memory, 'main', DATA);
  searches = 0;
});

test('en cuanto la pieza está, el salto y sus datos; después no se escribe ni se busca más', () => {
  unload();
  expect(keep()).toBe(false);
  load(HERE);
  expect(call(HERE, 10)).toBe(11);
  expect([keep(), call(HERE, 10)]).toEqual([true, 16]);
  memory.writes = 0;
  expect([keep(), memory.writes, searches]).toEqual([true, 0, 1]);
});

test('si la pieza se va y vuelve, limpia y en otro sitio, el salto se repone', () => {
  load(HERE);
  keep();
  unload();
  expect(keep()).toBe(false);
  load(THERE);
  expect([keep(), call(THERE, 10)]).toEqual([true, 16]);
});

test('cambiada de sitio sin que se la haya visto irse, también', () => {
  load(HERE);
  keep();
  load(THERE);
  expect([keep(), call(THERE, 10)]).toEqual([true, 16]);
});

test('un estado guardado con el salto dentro, al abrir la app, vale tal cual', () => {
  load(HERE);
  keep();
  code = new CodeHooks(memory, 'main', DATA);
  memory.writes = 0;
  expect([keep(), memory.writes, call(HERE, 10)]).toEqual([true, 0, 16]);
});

test('con el salto o el código de otra versión de la app, se pone al día', () => {
  load(HERE);
  keep();
  code = new CodeHooks(memory, 'main', DATA);
  expect([keep('add r0, r0, #100'), call(HERE, 10)]).toEqual([true, 116]);
  memory.put(HERE + 0x184, callTo(HERE + 0x184, BLOCK + 0x10));
  expect([keep('add r0, r0, #100'), call(HERE, 10)]).toEqual([true, 116]);
});

test('si lo que hay no es ni del juego ni nuestro, no se toca nada', () => {
  load(HERE);
  memory.put(HERE + 0x184, callTo(HERE + 0x184, 0x00100000)); // el parche de otro
  memory.writes = 0;
  expect([keep(), memory.writes]).toEqual([false, 0]);
  load(HERE);
  memory.w32(BLOCK + 0x10, 1); // el sitio del bloque, ocupado
  code = new CodeHooks(memory, 'main', DATA);
  memory.writes = 0;
  expect([keep(), memory.writes, call(HERE, 10)]).toEqual([false, 0, 11]);
});

test('sin la función en la pieza, no se busca otra vez hasta que la pieza cambie', () => {
  load(HERE);
  memory.w32(HERE + 0x180, 0);
  expect([keep(), keep(), searches]).toEqual([false, false, 1]);
  unload();
  keep();
  load(HERE);
  expect([keep(), searches]).toEqual([true, 2]);
});

test('apagar solo cambia los datos, y solo si el bloque es nuestro', () => {
  load(HERE);
  memory.writes = 0;
  code.off(BLOCK, OFF);
  expect([memory.writes, code.look(BLOCK, 16)]).toEqual([0, 'free']);
  keep();
  code.off(BLOCK, OFF);
  expect([call(HERE, 10), code.look(BLOCK, 16)]).toEqual([11, 'ours']);
  memory.w32(BLOCK, 1);
  expect(code.look(BLOCK, 16)).toBe('taken');
  expect(code.look(0x00700000, 16)).toBeNull();
});
