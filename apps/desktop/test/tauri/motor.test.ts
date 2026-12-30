// El motor de Rust entero, sin ventana, con los núcleos de verdad y programas de prueba nuestros en vez de juegos. Hay que
// compilarlo antes y decir dónde está en SS_MOTOR; sin eso se salta. Lo corre tauri.yml.
import { build } from 'esbuild';
import { type ChildProcess, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import {
  backdropRom,
  CAPTURE_COLOR_AT,
  consoleClock,
  idleRom,
  LOOP_CLOCK_AT,
  loopRom,
  savingRom,
} from '../../../../packages/adapters/libretro-desktop/src/test-rom';
import { forQuickjs, quickjs } from '../../prototype-tauri/quickjs/plugin';
import { decode, encode } from '../../prototype-tauri/wire';

const motor = process.env.SS_MOTOR;
const CORES = join(__dirname, '../../../../cores');
const LIMIT = 20_000;

const running: ChildProcess[] = [];
const dirs: string[] = [];
afterEach(async () => {
  for (const p of running.splice(0)) {
    if (p.exitCode !== null) continue;
    const gone = new Promise((r) => p.once('exit', r));
    p.kill();
    await gone;
  }
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true, maxRetries: 5 });
});

function folder() {
  const dir = mkdtempSync(join(tmpdir(), 'sslink-motor-'));
  dirs.push(dir);
  return dir;
}

/** Arranca el motor. `js`: otro programa en vez del motor de la app. */
function launch(rom: string, data: string, js?: string) {
  const p = spawn(motor!, { env: { ...process.env, SS_ROM: rom, SS_DATA: data, SS_CORES: CORES, ...(js && { SS_JS: js }) } });
  running.push(p);
  let log = '';
  p.stderr.on('data', (d) => (log += d));
  const exit = new Promise<number | null>((r) => p.once('exit', r));
  const hello = new Promise<{ port: number; token: string }>((ok, fail) => {
    p.stdout.once('data', (d) => ok(JSON.parse(String(d))));
    void exit.then(() => fail(new Error(`el motor no ha arrancado: ${log}`)));
  });
  hello.catch(() => {});
  return { hello, exit, log: () => log, close: () => (p.stdin.end(), exit) };
}

const slashes = (p: string) => p.replaceAll('\\', '/');

/** Corre `code` dentro del motor, en su QuickJS y con las funciones de Rust, y devuelve lo que deje en `out`. `dir` es la carpeta. */
async function inside(data: string, code: string): Promise<unknown> {
  const js = join(data, 'prueba.js');
  await build({
    ...forQuickjs,
    plugins: [quickjs],
    outfile: js,
    stdin: {
      resolveDir: join(__dirname, '../../prototype-tauri/quickjs'),
      loader: 'ts',
      contents: `import { native } from './globals';
        const [dir, out] = [${JSON.stringify(slashes(data))}, {}];
        ${code}
        native.log('PRUEBA ' + JSON.stringify(out));
        Object.assign(globalThis, { __done: () => true, __open() {}, __message() {}, __stop() {} });`,
    },
  });
  const engine = launch('', data, js);
  await engine.hello;
  const status = await engine.close();
  const said = /PRUEBA (.*)/.exec(engine.log())?.[1];
  if (status !== 0 || !said) throw new Error(`el programa ha fallado (${status}): ${engine.log()}`);
  return JSON.parse(said);
}

type Message = { t: string; id?: number; error?: string; action?: string; [k: string]: unknown };
type Frame = Message & { width: number; height: number; rgba: ArrayBuffer };

/** Lo mismo que la ventana: se conecta, marca el ritmo y contesta a cada imagen. */
async function play(name: string, rom: Uint8Array, data = folder()) {
  const path = join(data, name);
  writeFileSync(path, rom);
  const engine = launch(path, data);
  const { port, token } = await engine.hello;
  const socket = new WebSocket(`ws://127.0.0.1:${port}/${token}`);
  socket.binaryType = 'arraybuffer';
  const seen: Message[] = [];
  const waiting = new Set<() => void>();
  const send = (m: Message) => socket.send(encode(m));
  socket.onmessage = ({ data: raw }) => {
    const m = decode(raw) as Message;
    if (m.t === 'frame') send({ t: 'frame-ack' });
    seen.push(m);
    for (const look of [...waiting]) look();
  };
  /** El primer mensaje así, haya llegado ya o no. */
  const until = (test: (m: Message) => boolean) =>
    new Promise<Message>((ok, fail) => {
      const late = setTimeout(() => fail(new Error(`no ha llegado; sí ${[...new Set(seen.map((m) => m.t))]}\n${engine.log()}`)), LIMIT / 2);
      const look = () => {
        const m = seen.find(test);
        if (!m) return;
        clearTimeout(late);
        waiting.delete(look);
        ok(m);
      };
      waiting.add(look);
      look();
    });
  await new Promise((ok, fail) => {
    socket.onopen = ok;
    socket.onerror = fail;
  });
  const pulse = setInterval(() => socket.readyState === WebSocket.OPEN && send({ t: 'refresh', at: performance.now() }), 16);
  let id = 0;
  return {
    data,
    seen,
    send,
    until,
    log: engine.log,
    drive: async (frames: number) => {
      const mine = ++id;
      send({ t: 'drive', id: mine, frames, state: { buttons: 0, pointer: { x: 0, y: 0, pressed: false } } });
      const done = await until((m) => m.t === 'driven' && m.id === mine);
      expect(done.error).toBeUndefined();
      return done;
    },
    async close() {
      clearInterval(pulse);
      return engine.close();
    },
  };
}

/** La ROM que pinta el fondo, con el color (BGR555) dentro de ella: nadie tiene que escribirlo en la memoria. */
function colorRom(color: number): Uint8Array {
  const rom = backdropRom({ capture: false });
  const view = new DataView(rom.buffer);
  const [program, size, loadedAt] = [0x200, 0x200, 0x0200_0000];
  const literal = Array.from({ length: size / 4 }, (_, i) => program + i * 4).find((at) => view.getUint32(at, true) === CAPTURE_COLOR_AT)!;
  view.setUint32(literal, loadedAt + size - 4, true);
  view.setUint32(program + size - 4, color, true);
  return rom;
}

describe.skipIf(!motor)('el motor en Rust', { timeout: LIMIT }, () => {
  test('sin la clave no se entra, y quien la sabe entra después', async () => {
    const data = folder();
    const rom = join(data, 'color.nds');
    writeFileSync(rom, colorRom(0));
    const engine = launch(rom, data);
    const { port, token } = await engine.hello;
    const enters = (path: string) =>
      new Promise<boolean>((r) => {
        const s = new WebSocket(`ws://127.0.0.1:${port}/${path}`);
        s.onopen = () => r(true);
        s.onerror = () => r(false);
      });
    expect(await enters('')).toBe(false);
    expect(await enters('0'.repeat(token.length))).toBe(false);
    expect(await enters(token)).toBe(true);
  });

  test.each([
    ['?resolution=2', 2],
    ['?resolution=0', 1],
    ['?resolution=9', 1],
    ['', 1],
  ])('la ventana dice a qué resolución se dibuja: «%s»', async (query, resolution) => {
    const data = folder();
    const js = join(data, 'prueba.js');
    writeFileSync(
      js,
      "let done = false; Object.assign(globalThis, { __open(config) { native.log('PRUEBA ' + JSON.parse(config).resolution); done = true; }, __timers: () => 1000, __done: () => done, __message() {}, __stop: () => (done = true) });",
    );
    const engine = launch('', data, js);
    const { port, token } = await engine.hello;
    new WebSocket(`ws://127.0.0.1:${port}/${token}${query}`).onerror = () => {};
    await expect.poll(engine.log, { timeout: LIMIT / 2 }).toContain('PRUEBA');
    expect(engine.log()).toContain(`PRUEBA ${resolution}\n`);
    await engine.close();
  });

  test('la imagen llega entera y con sus colores', async () => {
    const game = await play('color.nds', colorRom(0x001f)); // rojo
    await game.drive(30);
    const { width, height, rgba } = game.seen.findLast((m) => m.t === 'frame') as Frame;
    expect([width, height, rgba.byteLength]).toEqual([256, 384, 256 * 384 * 4]);
    const pixels = new Uint8Array(rgba);
    const [r, g, b, a] = pixels;
    expect([r > 240, g, b, a]).toEqual([true, 0, 0, 255]);
    const last = (191 * 256 + 255) * 4; // la esquina de abajo de la pantalla de arriba
    expect([...pixels.subarray(last, last + 4)]).toEqual([r, g, b, a]);
    expect(game.seen.some((m) => m.t === 'audio' && (m.samples as ArrayBuffer).byteLength > 0)).toBe(true);
    expect(await game.close()).toBe(0);
  });

  test('guarda un estado en el disco y lo vuelve a cargar', async () => {
    const game = await play('color.nds', colorRom(0x03e0));
    await game.drive(30);
    for (const action of ['save', 'load']) {
      const before = game.seen.length;
      game.send({ t: 'state', action, slot: 1 });
      expect(await game.until((m) => m.t === 'state-done' && game.seen.indexOf(m) >= before)).toMatchObject({ ok: true });
    }
    expect(readdirSync(join(game.data, 'states', 'color')).length).toBeGreaterThan(0);
    await game.drive(5);
    expect(await game.close()).toBe(0);
  });

  test('lo que guarda el juego llega al disco al cerrar, y al abrirlo otra vez se conserva', async () => {
    const game = await play('guarda.gba', savingRom());
    await game.drive(10);
    expect(await game.close()).toBe(0);
    const file = join(game.data, 'saves', 'guarda.sav');
    expect(existsSync(file), game.log()).toBe(true);
    const saved = readFileSync(file);
    expect(saved[0]).toBe(0x5a);

    saved[100] = 0x77; // para saber que sale de aquí y no del juego
    writeFileSync(file, saved);
    const again = await play('guarda.gba', savingRom(), game.data);
    await again.drive(10);
    expect(await again.close()).toBe(0);
    expect(readFileSync(file).equals(saved)).toBe(true);
  });

  test('la memoria de la GBA se lee y se escribe por las direcciones del juego, también el código', async () => {
    const data = folder();
    writeFileSync(join(data, 'bucle.gba'), loopRom());
    const seen = await inside(
      data,
      `
      import { openEmulator } from '../../../../packages/adapters/libretro-desktop/src/cores';
      import { armMov, LOOP_AT } from '../../../../packages/adapters/libretro-desktop/src/test-rom';
      const [EWRAM, IWRAM] = [0x0200_0000, 0x0300_0000];
      const emu = openEmulator({ id: 'gba', memoryMap: [{ name: 'main', base: EWRAM, size: 0x0800_0000 }] }, ${JSON.stringify(slashes(CORES))}, { system: dir, save: dir }, {});
      emu.load(native.readAt(dir + '/bucle.gba', 0, 0x400), 'bucle.gba');
      const run = () => emu.runFrame(false);
      const marks = () => { const v = emu.read('main', { address: EWRAM, length: 8 }); return v && [v.u32(EWRAM), v.u32(EWRAM + 4)]; };
      out.early = marks();
      run(); run(); run();
      out.zones = emu.zones();
      out.marks = marks();
      out.outside = emu.read('main', { address: EWRAM + 0x3_fffe, length: 4 });
      const moment = emu.checkpoint();
      out.written = emu.writeCode('main', [{ address: LOOP_AT, bytes: armMov(2) }, { address: IWRAM, bytes: armMov(3) }]);
      run();
      out.changed = marks();
      out.back = moment.back();
      run();
      out.restored = marks();
      emu.unload();`,
    );
    expect(seen).toEqual({
      early: null,
      zones: [
        { address: 0x0200_0000, length: 0x4_0000 },
        { address: 0x0300_0000, length: 0x8000 },
        { address: 0x0800_0000, length: 0x400 },
      ],
      marks: [1, 1],
      outside: null,
      written: true,
      changed: [2, 3],
      back: true,
      restored: [1, 1],
    });
  });

  test.runIf(process.platform === 'win32')('la hora elegida llega a la DS y a la GBA, y al quitarla vuelve la del PC', async () => {
    const data = folder();
    const other = (new Date().getHours() + 12) % 24;
    writeFileSync(join(data, 'quieta.nds'), idleRom());
    writeFileSync(join(data, 'bucle.gba'), loopRom());
    const hours = (file: string, core: string, look: string) =>
      inside(
        data,
        `
      import { openEmulator } from '../../../../packages/adapters/libretro-desktop/src/cores';
      const emu = openEmulator({ id: '${core}', memoryMap: [{ name: 'main', base: 0x0200_0000, size: 0x40_0000 }] }, ${JSON.stringify(slashes(CORES))}, { system: dir, save: dir }, {});
      emu.load(native.readAt(dir + '/${file}', 0, native.size(dir + '/${file}')), '${file}');
      const look = (name) => { for (let i = 0; i < 5; i++) emu.runFrame(false); ${look} };
      look('antes');
      emu.setClockHour(${other});
      look('elegida');
      emu.setClockHour(null);
      look('despues');
      emu.unload();`,
      );

    const now = () => new Date().getHours();
    const before = now();
    await hours('quieta.nds', 'nds', "native.write(dir + '/' + name, emu.saveState());");
    const ds = ['antes', 'elegida', 'despues'].map((name) => consoleClock(readFileSync(join(data, name))).hour);
    // El quinto byte del reloj del cartucho, en BCD: un byte por cada bit.
    const gba = await hours(
      'bucle.gba',
      'gba',
      `const bits = [...emu.read('main', { address: ${LOOP_CLOCK_AT + 32}, length: 6 }).raw]; out[name] = bits.reduce((n, bit, at) => n + bit * [1, 2, 4, 8, 10, 20][at], 0);`,
    );
    const real = [before, now()]; // por si cambia la hora a mitad
    for (const [first, chosen, last] of [ds, Object.values(gba as Record<string, number>)]) {
      expect(real).toContain(first);
      expect(chosen).toBe(other);
      expect(real).toContain(last);
    }
  });

  test('la partida de la 3DS, un archivo suelto: se coloca, se entrega cuando el juego termina de escribirla y se vacía con otra ROM', async () => {
    const data = folder();
    const rom = new Uint8Array(0x4200); // un cartucho que solo tiene título
    const view = new DataView(rom.buffer);
    rom.set(Buffer.from('NCSD'), 0x100);
    view.setUint32(0x120, 0x20, true);
    rom.set(Buffer.from('NCCH'), 0x4100);
    view.setBigUint64(0x4118, 0x0004000000055e00n, true);
    writeFileSync(join(data, 'juego.3ds'), rom);
    const zeros = '0'.repeat(32);
    const folderOfSave = `${slashes(data)}/Azahar/sdmc/Nintendo 3DS/${zeros}/${zeros}/title/00040000/00055e00/data/00000001`;
    const seen = await inside(
      data,
      `
      import { AzaharSave } from '../../../../packages/adapters/libretro-desktop/src/azahar-save';
      const main = ${JSON.stringify(`${folderOfSave}/main`)};
      const save = new AzaharSave(dir);
      save.start(dir + '/juego.3ds');
      out.placed = save.write(Uint8Array.of(1, 2, 3)) && [...native.readAt(main, 0, 100)];
      native.write(main, Uint8Array.of(7, 8, 9, 10)); // el juego guarda
      for (let i = 0; i < 20; i++) save.advanced();
      out.halfway = [...save.read()];
      for (let i = 0; i < 60; i++) save.advanced();
      out.delivered = [...save.read()];`,
    );
    expect(seen).toEqual({ placed: [1, 2, 3], halfway: [1, 2, 3], delivered: [7, 8, 9, 10] });
    expect(readFileSync(`${folderOfSave}.metadata`)).toHaveLength(16);
    await inside(
      data,
      `
      import { AzaharSave } from '../../../../packages/adapters/libretro-desktop/src/azahar-save';
      new AzaharSave(dir).start(dir + '/juego.3ds');`,
    );
    expect(existsSync(folderOfSave)).toBe(false);
  });
});
