// PROTOTIPO (#544). La ventana de ss-link en un navegador, con el motor en Rust: para ver cómo queda en una pantalla de móvil
// sin tener la app. El motor corre en este PC, así que aquí no se mide nada (eso, movil.mjs). Solo la ve este equipo.
// Antes, una vez: node build.mjs y, en src-tauri, cargo build --release --no-default-features --bin motor
// Uso: node interfaz.mjs --rom=<rom.nds> --partida=<copia.sav> --datos=<carpeta temporal> [--puerto=47900] [--adb=<dispositivo>]
// Con --adb, la abre también el navegador de ese Android (virtual o por USB): se le reenvían los puertos.
import { execFileSync, spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { basename, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const option = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const [rom, save, data, port] = [option('rom'), option('partida'), option('datos'), Number(option('puerto') ?? 47900)];
if (!rom || !save || !data) throw new Error('Faltan --rom, --partida o --datos');
const device = option('adb');
const forward = (n) => device && execFileSync(process.env.ADB ?? 'adb', ['-s', device, 'reverse', `tcp:${n}`, `tcp:${n}`]);
const at = (path) => fileURLToPath(new URL(path, import.meta.url));

mkdirSync(join(data, 'saves'), { recursive: true });
// Si ya hay una, es la de la otra vez: se sigue desde ahí.
const copy = join(data, 'saves', `${basename(rom, extname(rom))}.sav`);
if (!existsSync(copy)) copyFileSync(save, copy);
/** El motor atiende a una sola ventana, y al irse ella guarda y sale: cada vez que se abre el juego, uno nuevo. */
let engine = null;
async function start() {
  if (engine && engine.exitCode === null) {
    const gone = new Promise((ok) => engine.once('exit', ok));
    engine.stdin.end();
    await gone;
  }
  engine = spawn(at('src-tauri/target/release/motor'), {
    env: { ...process.env, SS_ROM: rom, SS_DATA: data, SS_CORES: at('../../../cores') },
    stdio: ['pipe', 'pipe', 'inherit'],
  });
  const hello = await new Promise((ok, fail) => {
    engine.stdout.once('data', (d) => ok(String(d).split('\n')[0]));
    engine.once('error', fail);
    engine.once('exit', (code) => fail(new Error(`El motor no arranca (${code})`)));
  });
  engine.stdout.resume();
  forward(JSON.parse(hello).port);
  return hello;
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' };
/** De uno en uno: dos a la vez dejarían un motor suelto. */
let turn = Promise.resolve();
createServer(async (req, res) => {
  const name = basename(req.url.split('?')[0]) || 'index.html';
  if (name === 'motor') {
    // Solo desde esta página: otra web abierta en el navegador no puede pedir la clave del motor ni pararlo.
    if (req.method !== 'POST' || req.headers.origin !== `http://127.0.0.1:${port}`) return void res.writeHead(403).end();
    const mine = turn.then(start);
    turn = mine.catch(() => {});
    return void mine.then(
      (hello) => res.writeHead(200, { 'content-type': 'application/json' }).end(hello),
      (err) => (console.error(err), res.writeHead(500).end(err.message)),
    );
  }
  try {
    let body = readFileSync(at(`dist-web/${name}`));
    if (name === 'index.html') body = String(body).replace('<script src="measure.js"></script>', '');
    res.writeHead(200, { 'content-type': TYPES[extname(name)] ?? 'application/octet-stream', 'cache-control': 'no-store' }).end(body);
  } catch {
    res.writeHead(404).end();
  }
}).listen(port, '127.0.0.1', () => {
  forward(port);
  console.log(`http://127.0.0.1:${port}`);
});
