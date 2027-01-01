// PROTOTIPO (#544). Prueba la app entera en Rust sin ventana: hace de ella por el WebSocket, como shim.ts. Un programa de GBA hecho aquí
// se abre, da imagen, se cierra y se cae; con un juego de verdad (SS_ROM), además, la biblioteca.
// Uso: node principal.mjs [--motor=<motor.exe>] [--fotos]   (antes: node build.mjs, y compilar el motor)
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { decode, encode } from './wire.ts';
const { WebSocket } = createRequire(import.meta.url)('ws');

const at = (path) => fileURLToPath(new URL(path, import.meta.url));
const option = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const motor = option('motor') ?? join(process.env.CARGO_TARGET_DIR ?? at('src-tauri/target'), 'pruebas', process.platform === 'win32' ? 'motor.exe' : 'motor');
const work = mkdtempSync(join(tmpdir(), 'ss-principal-'));
const data = join(work, 'datos');
const pick = join(work, 'elegir.txt');
writeFileSync(pick, '');

let failed = 0;
const check = (what, ok, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'bien' : 'MAL '}  ${what}${ok || detail === '' ? '' : `: ${JSON.stringify(detail)?.slice(0, 400)}`}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** Espera a que algo se cumpla, y si no llega, lo dice. */
async function until(what, f, ms = 6000) {
  for (const end = performance.now() + ms; performance.now() < end; await sleep(10)) {
    const got = f();
    if (got) return got;
  }
  throw new Error(`no ha llegado: ${what}`);
}

function open(...args) {
  const app = spawn(motor, ['--principal', ...args], {
    env: { ...process.env, SS_DATA: data, SS_RESOURCES: dirname(at('../../../cores')), SS_PICK: pick },
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  const said = [];
  const log = [];
  createInterface(app.stdout).on('line', (line) => said.push(JSON.parse(line)));
  app.stderr.on('data', (d) => log.push(String(d)));
  const gone = new Promise((r) => app.once('exit', r));
  return { app, said, log, gone, hello: () => until('la app', () => said.find((m) => m.port)) };
}

/** Un WebSocket que guarda lo que llega. */
async function connect({ port, token }) {
  const socket = new WebSocket(`ws://127.0.0.1:${port}/${token}`);
  socket.binaryType = 'arraybuffer';
  const got = [];
  socket.on('message', (b) => got.push(decode(b)));
  await new Promise((ok, fail) => (socket.once('open', ok), socket.once('error', fail)));
  return { socket, got, send: (m) => socket.send(encode(m)) };
}
async function windowOf(hello, languages = ['es-ES', 'en']) {
  const w = await connect(hello);
  let last = 0;
  const invoke = async (channel, ...args) => {
    const id = ++last;
    w.send({ id, channel, args });
    const m = await until(channel, () => w.got.find((x) => x.id === id));
    if (m.error !== undefined) throw new Error(m.error);
    return m.value;
  };
  w.send({ channel: 'hello', args: [languages] });
  return { ...w, invoke, event: (name, from = 0) => until(name, () => w.got.slice(from).find((m) => m.event === name)) };
}

/** Pinta de rojo el primer píxel y se queda quieto (mgba.test.ts). */
function program() {
  const rom = Buffer.alloc(0x400);
  rom.writeUInt32LE(0xea00002e, 0);
  rom.write('ROJO', 0xa0);
  rom.write('ROJO', 0xac); // el código del juego: ninguno de los conocidos
  rom[0xb2] = 0x96;
  [0xe3a00301, 0xe3a01b01, 0xe3811003, 0xe1c010b0, 0xe3a00406, 0xe3a0101f, 0xe1c010b0, 0xeafffffe].forEach((word, i) => rom.writeUInt32LE(word, 0xc0 + i * 4));
  const file = join(work, 'rojo.gba');
  writeFileSync(file, rom);
  return file;
}

/** Abre un juego y mira que hable y dé imagen. */
async function play(w, path) {
  const from = w.got.length;
  const id = await w.invoke('load-rom', path, 1);
  const engine = await connect((await w.event('engine-port', from)).args[0]);
  const tick = setInterval(() => (engine.send({ t: 'refresh' }), engine.send({ t: 'frame-ack' })), 16);
  engine.socket.once('close', () => clearInterval(tick));
  const session = await until(
    'la sesión',
    () => {
      const e = engine.got.find((m) => m.t === 'error');
      if (e) throw new Error(e.message);
      return engine.got.find((m) => m.t === 'session');
    },
    40000,
  );
  const frame = await until('una imagen', () => engine.got.find((m) => m.t === 'frame'), 40000);
  return { id, session, frame, engine };
}
const processes = (parent) =>
  (process.platform === 'win32'
    ? execFileSync('powershell', ['-NoProfile', '-Command', `(Get-CimInstance Win32_Process -Filter 'ParentProcessId=${parent}').ProcessId`], {
        encoding: 'utf8',
      })
    : execFileSync('pgrep', ['-P', String(parent)], { encoding: 'utf8' })
  )
    .trim()
    .split(/\s+/)
    .map(Number);

const all = [];
try {
  const one = open(`--rom=${program()}`, '--rooms-url=ws://127.0.0.1:8787');
  all.push(one);
  const w = await windowOf(await one.hello());
  const language = await w.invoke('language');
  check('el idioma es el del sistema', language.locale === 'es' && language.choice === null, language);
  const info = await w.invoke('app-info');
  check('dice el servidor de salas', info.roomsUrl === 'ws://127.0.0.1:8787', info);
  check(
    'no carga un archivo que no ha dado ella',
    await w.invoke('load-rom', join(work, 'otro.gba'), 1).then(
      () => false,
      (e) => e.message.length > 0,
    ),
  );
  const [path] = (await w.event('autoload')).args;
  const first = await play(w, path);
  const red = () => first.engine.got.find((m) => m.t === 'frame' && m.width === 240 && [...new Uint8Array(m.rgba, 0, 4)].join() === '248,0,0,255');
  check('abre el juego de --rom y da su imagen', await until('el píxel rojo', red));
  const list = await w.invoke('catalog');
  check(
    'lo apunta en la biblioteca, con el nombre de su partida',
    list.entries.length === 1 && list.entries[0].id === first.id && list.entries[0].save === 'rojo' && !list.entries[0].missing,
    list.entries,
  );

  const other = open();
  all.push(other);
  check('una segunda copia sale sola', (await Promise.race([other.gone, sleep(8000).then(() => 'sigue')])) === 0);
  await until('traer al frente la primera', () => one.said.find((m) => m.do === 'focus'));
  check('y trae al frente la primera', true);

  // La ventana se vuelve a cargar: la app sigue.
  w.socket.close();
  const again = await windowOf(await one.hello());
  check('la ventana se puede volver a cargar', (await again.invoke('catalog')).entries.length === 1);
  check('el motor sigue', first.engine.socket.readyState === WebSocket.OPEN);

  // Dentro del mismo proceso (SS_ENGINE=here, como en Android) no se puede caer solo, y solo cabe un juego.
  const apart = process.env.SS_ENGINE !== 'here';
  if (apart) {
    for (const child of processes(one.app.pid)) process.kill(child);
    const crash = await again.event('engine-crashed');
    check('avisa si el motor se cae', typeof crash.args[0] === 'number', crash);
  }

  // La partida que se lleva o trae el jugador.
  const mine = new Uint8Array([1, 2, 3, 250]);
  const copy = join(work, 'copia.sav');
  check('si se cancela, no guarda ninguna copia de la partida', (await again.invoke('store-save', mine)) === false && !existsSync(copy));
  check('y no trae ninguna', (await again.invoke('pick-save')) === null);
  writeFileSync(pick, copy);
  check('guarda la partida donde se le dice', (await again.invoke('store-save', mine)) === true && readFileSync(copy).equals(mine));
  const ask = one.said.findLast((m) => m.do === 'pick');
  check('propone el nombre de la partida del juego', ask.save === 'rojo.sav' && ask.filters[0].extensions[0] === 'sav', ask);
  const picked = await again.invoke('pick-save');
  check('y la trae', picked.name === 'copia.sav' && Buffer.from(picked.data).equals(mine), picked);
  check('dejando elegir también la de 3DS, que no tiene extensión', one.said.findLast((m) => m.do === 'pick').filters.length === 2);
  writeFileSync(pick, '');

  const spanish = (await again.invoke('set-language', 'en')).locale;
  check('cambia de idioma', spanish === 'en');
  check('y lo guarda', JSON.parse(readFileSync(join(data, 'config.json'), 'utf8')).language === 'en');

  if (apart && process.env.SS_ROM) {
    writeFileSync(pick, process.env.SS_ROM);
    const seen = await again.invoke('preview-rom');
    check('reconoce el juego que se elige', seen?.game && seen.verified, seen);
    const id = await again.invoke('accept-rom');
    const game = await play(again, await again.invoke('library-path', id));
    check('lo abre', game.id === id && game.session.game !== null, game.session);
    await again.invoke('change-game');
    await until('que acabe el motor', () => game.engine.socket.readyState === WebSocket.CLOSED);
    check('al cambiar de juego, su motor acaba', true);
    const back = await play(again, await again.invoke('library-path', id));
    check('y se puede volver a abrir', back.id === id);
    const cover = await again.invoke('cover', seen.game);
    check('la carátula, si aquí se puede descargar', cover === null || cover.length > 24);
    // Otra copia del mismo juego: pregunta qué partida usar.
    const from = again.got.length;
    writeFileSync(pick, process.env.SS_ROM);
    await again.invoke('preview-rom');
    const accepted = again.invoke('accept-rom');
    const asked = await Promise.race([again.event('ask', from), accepted]);
    check('elegir el que ya está no pregunta nada', asked === id, asked);
  }
  if (!apart) {
    await again.invoke('change-game');
    await until('que acabe el motor', () => first.engine.socket.readyState === WebSocket.CLOSED);
    check('el motor acaba dentro del mismo proceso', true);
  }
  one.app.stdin.end();
  check('al cerrar, el motor guarda y todo acaba', (await Promise.race([one.gone, sleep(12000).then(() => 'sigue')])) === 0);
  const noise = one.log
    .join('')
    .split('\n')
    .filter((l) => /Error|error|panicked|sin capturar/.test(l) && !/retro|melon|gba/i.test(l));
  check('sin errores en el registro', noise.length === 0, noise);
} catch (err) {
  failed++;
  console.log(`MAL   ${err.stack}`);
  for (const { log } of all) console.log(log.join('').slice(-3000));
} finally {
  for (const { app } of all) if (app.exitCode === null) app.kill();
}
await sleep(200);
if (existsSync(work)) rmSync(work, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
console.log(failed ? `${failed} mal` : 'todo bien');
process.exit(failed ? 1 : 0);
