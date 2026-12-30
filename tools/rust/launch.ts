// Corre una herramienta dentro del motor de Rust, el de la app: el emulador en Rust y ella en QuickJS, como los plugins.
// Uso: tsx rust/launch.ts <herramienta.ts> [sus argumentos]. Por fuera es igual que `tsx <herramienta.ts> …`: escribe lo mismo,
// acaba con el mismo código y, si se lanza con `fork`, manda y recibe los mismos mensajes. SS_MOTOR dice otro motor.
import { type ChildProcess, fork, spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { cpus, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { decode, encode } from '../../apps/desktop/prototype-tauri/wire';
import { bundle } from './bundle';
import { MOTOR, whyNoMotor } from './motor';
import type { FromProgram, Start, ToProgram } from './messages';

async function main(): Promise<void> {
  const [tool, ...args] = process.argv.slice(2);
  if (!tool) throw new Error('Uso: tsx rust/launch.ts <herramienta.ts> [argumentos]');
  const why = whyNoMotor();
  if (why) throw new Error(why);

  // Lo que llega antes de que el programa esté en marcha espera.
  const early: ToProgram[] = [];
  let tell = (m: ToProgram): void => void early.push(m);
  process.on('message', (m) => tell({ t: 'ipc', m }));

  const file = resolve(tool);
  const code = await bundle(file);
  const dir = mkdtempSync(join(tmpdir(), 'sslink-rust-'));
  const forget = () => rmSync(dir, { recursive: true, force: true });
  process.on('exit', forget);
  writeFileSync(join(dir, 'program.js'), code);

  const start: Start = {
    argv: [process.execPath, file, ...args],
    execPath: process.execPath,
    execArgv: [...process.execArgv, __filename],
    platform: process.platform,
    cpus: cpus().length,
    cwd: process.cwd(),
    ipc: !!process.send,
  };
  const child = spawn(MOTOR, {
    env: { ...process.env, SS_JS: join(dir, 'program.js'), SS_PROGRAM: JSON.stringify(start), SS_RAW: '1' },
    stdio: ['pipe', 'pipe', 'inherit'],
  });
  let over = false;
  const sending = new Set<Promise<void>>();
  function pass(m: unknown) {
    const sent = new Promise<void>((done) => process.send!(m, undefined, undefined, () => done())).then(() => void sending.delete(sent));
    sending.add(sent);
  }
  const end = (exitCode: number) => {
    if (over) return;
    over = true;
    // En Windows lo que va a una tubería sale después: hay que esperar a lo último.
    const flushed = [process.stdout, process.stderr].map((s) => new Promise<void>((done) => s.write('', () => done())));
    child.kill();
    void Promise.all([...flushed, ...sending]).then(() => process.exit(exitCode));
  };
  child.once('exit', (exitCode) => {
    if (!over) console.error(`El motor de Rust se ha cerrado (${exitCode})`);
    end(exitCode || 1);
  });
  // Si a quien lo ha lanzado le pasa algo, el programa acaba por su cuenta y borra lo suyo.
  if (process.send) process.once('disconnect', () => child.stdin.end());

  const hello = await new Promise<{ port: number; token: string }>((done) => {
    let text = '';
    const read = (d: Buffer) => {
      text += d.toString('latin1');
      const at = text.indexOf('\n');
      if (at < 0) return;
      child.stdout.off('data', read);
      done(JSON.parse(text.slice(0, at)));
      process.stdout.write(text.slice(at + 1));
      child.stdout.pipe(process.stdout, { end: false }); // lo que escriba el núcleo
    };
    child.stdout.on('data', read);
  });
  const link = new WebSocket(`ws://127.0.0.1:${hello.port}/${hello.token}`);
  link.binaryType = 'arraybuffer';
  link.onopen = () => {
    tell = (m) => link.send(encode(m));
    early.splice(0).forEach(tell);
  };

  const rooms = new Map<number, WebSocket>();
  function openRoom(id: number, url: string) {
    const room = new WebSocket(url);
    room.binaryType = 'arraybuffer';
    rooms.set(id, room);
    room.onopen = () => tell({ t: 'ws', id, e: 'open' });
    room.onmessage = ({ data }) => tell({ t: 'ws', id, e: 'message', data });
    room.onerror = () => tell({ t: 'ws', id, e: 'error' });
    room.onclose = ({ code: why }) => {
      rooms.delete(id);
      tell({ t: 'ws', id, e: 'close', code: why });
    };
  }
  const children = new Map<number, ChildProcess>();
  function openChild({ id, kind, file: what, args: given, options }: Extract<FromProgram, { t: 'child' }>) {
    // Dentro, `process.execArgv` ya lleva este lanzador: a él no se le pasa dos veces.
    const execArgv = resolve(what) === __filename ? process.execArgv : options.execArgv;
    const opened = kind === 'fork' ? fork(what, given, { ...options, ...(execArgv && { execArgv }) }) : spawn(what, given, options);
    children.set(id, opened);
    const pass = (e: Extract<ToProgram, { t: 'child' }>['e']) => (x: unknown) => tell({ t: 'child', id, e, data: x instanceof Error ? x.message : x });
    opened.stdout?.on('data', pass('stdout'));
    opened.stderr?.on('data', pass('stderr'));
    for (const e of ['message', 'error', 'exit', 'close'] as const) opened.on(e, pass(e));
    opened.once('close', () => children.delete(id));
  }
  link.onmessage = ({ data }) => {
    const m = decode(data as ArrayBuffer) as FromProgram;
    if (m.t === 'started') forget();
    else if (m.t === 'out') process.stdout.write(m.text);
    else if (m.t === 'err') process.stderr.write(m.text);
    else if (m.t === 'ipc') pass(m.m);
    else if (m.t === 'ws-open') openRoom(m.id, m.url);
    else if (m.t === 'ws-send') rooms.get(m.id)?.send(m.data as string);
    else if (m.t === 'ws-close') rooms.get(m.id)?.close();
    else if (m.t === 'child') openChild(m);
    else if (m.t === 'child-send') children.get(m.id)?.send(m.m as object);
    else if (m.t === 'child-kill') children.get(m.id)?.kill();
    else if (m.t === 'exit') end(m.code);
  };
}

main().catch((err: Error) => {
  console.error(err.message);
  process.exit(1);
});
