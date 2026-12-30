// Que una herramienta haga lo mismo dentro del motor de Rust que en Node. Sin el motor compilado se salta (lo corre tauri.yml).
import { type ChildProcess, fork, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, test } from 'vitest';
import { WebSocketServer } from 'ws';
import { MOTOR, whyNoMotor } from './motor';

const TSX = ['--import', 'tsx'];
const at = (f: string) => join(__dirname, f);
const file = (name: string) => at(`fixtures/${name}.ts`);
const LIMIT = 30_000;

function output(child: ChildProcess) {
  let [out, err] = ['', ''];
  child.stdout?.on('data', (d) => (out += d));
  child.stderr?.on('data', (d) => (err += d));
  return new Promise<{ code: number | null; out: string; err: string }>((done) => child.once('close', (code) => done({ code, out, err })));
}
const env = { ...process.env, SS_UNA: 'con ñ y\n«línea»' };
const inNode = (name: string, ...args: string[]) => output(spawn(process.execPath, [...TSX, file(name), ...args], { env }));
const inRust = (name: string, ...args: string[]) => output(spawn(process.execPath, [...TSX, at('launch.ts'), file(name), ...args], { env }));

describe.skipIf(!existsSync(MOTOR))('una herramienta dentro del motor de Rust', { timeout: LIMIT }, () => {
  beforeAll(() => {
    const why = whyNoMotor();
    if (why) throw new Error(why);
  });

  test('lo que usa de Node da lo mismo que en Node', async () => {
    const [node, rust] = await Promise.all([inNode('todo', 'uno', 'dos y', '--tres'), inRust('todo', 'uno', 'dos y', '--tres')]);
    expect(node.err).toBe('');
    expect(rust.err).toBe('');
    expect(rust.out.split('\n')).toEqual(node.out.split('\n'));
    expect([node.code, rust.code]).toEqual([3, 3]);
  });

  test.each(['uno', 'lanza', 'promesa', 'temporizador', 'mirada', 'turnos', 'procesos'])('acaba igual: %s', async (how) => {
    const [node, rust] = await Promise.all([inNode('hijo', how), inRust('hijo', how)]);
    expect(rust.out).toBe(node.out);
    expect(rust.code).toBe(node.code);
    const said = /lanza al cargar|nadie la mira|lanza después/.exec(node.err)?.[0];
    if (said) expect(rust.err).toContain(said);
  });

  // Sin compararlo con Node: en Linux, Node pierde lo que aún no ha salido por la tubería al llamar a `process.exit`.
  test('al acabar sale todo lo escrito', async () => {
    const { out, code } = await inRust('hijo', 'mucho');
    const lines = out.trimEnd().split('\n');
    expect([lines.length, lines.at(-1)?.slice(0, 10), code]).toEqual([2000, 'línea 1999', 0]);
  });

  test('los mensajes de fork van y vienen, también el último', async () => {
    const child = fork(at('launch.ts'), [file('hijo'), 'mensajes'], { execArgv: TSX, stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
    const got: unknown[] = [];
    child.on('message', (m) => {
      got.push(m);
      if (m === 'listo') [1, 2, 3].forEach((n) => child.send({ n }));
    });
    expect(await new Promise((r) => child.once('close', r))).toBe(5);
    expect(got).toEqual(['listo', { n: 2 }, { n: 4 }, { n: 6 }]);
  });

  test('si quien lo ha lanzado se va, acaba', async () => {
    const child = fork(at('launch.ts'), [file('hijo'), 'mensajes'], { execArgv: TSX, stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
    const closed = new Promise((r) => child.once('exit', r)); // sin canal, Node no avisa con `close`
    await new Promise((r) => child.once('message', r));
    child.disconnect();
    expect(await closed).toBe(0);
  });

  test('un WebSocket sale del motor', async () => {
    const rooms = new WebSocketServer({ port: 0, host: '127.0.0.1' });
    await new Promise((r) => rooms.once('listening', r));
    const { port } = rooms.address() as { port: number };
    rooms.on('connection', (s) => s.on('message', (m) => s.send(`${m} de vuelta`)));
    try {
      const { code, out, err } = await inRust('hijo', 'sala', `ws://127.0.0.1:${port}`);
      expect({ code, out, err }).toEqual({ code: 0, out: 'llega hola de vuelta\ncerrado\n', err: '' });
    } finally {
      rooms.close();
    }
  });
});
