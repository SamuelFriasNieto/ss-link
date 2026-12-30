// PROTOTIPO (#544). La app en un navegador, con el proceso principal y el motor en Rust: para ver cómo queda en una pantalla de móvil
// sin tener la app. Corre en este PC, así que aquí no se mide nada (eso, movil.mjs). Solo la ve este equipo.
// Antes, una vez: node build.mjs y, en src-tauri, cargo build --release --no-default-features --bin motor
// Uso: node interfaz.mjs --datos=<carpeta temporal> [--rom=<rom>] [--partida=<copia.sav>] [--elegir=<rom>] [--puerto=47900] [-- opciones de la app]
//   --rom la abre al cargar; --elegir es la que sale al pulsar «Elegir», donde la app abriría el diálogo del sistema.
import { spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const option = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const [rom, save, data, chosen, port] = [option('rom'), option('partida'), option('datos'), option('elegir'), Number(option('puerto') ?? 47900)];
if (!data) throw new Error('Falta --datos');
const at = (path) => fileURLToPath(new URL(path, import.meta.url));

mkdirSync(join(data, 'saves'), { recursive: true });
if (rom && save) {
  // Si ya hay una, es la de la otra vez: se sigue desde ahí.
  const copy = join(data, 'saves', `${basename(rom, extname(rom))}.sav`);
  if (!existsSync(copy)) copyFileSync(save, copy);
}
const pick = join(resolve(data), 'elegir.txt');
writeFileSync(pick, chosen ? resolve(chosen) : '');
const rest = process.argv.indexOf('--');
const app = spawn(
  option('motor') ?? at('src-tauri/target/release/motor'),
  ['--principal', ...(rom ? [`--rom=${resolve(rom)}`] : []), ...(rest < 0 ? [] : process.argv.slice(rest + 1))],
  {
    env: { ...process.env, SS_DATA: resolve(data), SS_RESOURCES: dirname(at('../../../cores')), SS_PICK: pick },
    stdio: ['pipe', 'pipe', 'inherit'],
  },
);
app.once('exit', (code) => process.exit(code ?? 1));
const hello = await new Promise((ok) => createInterface(app.stdout).on('line', (line) => (line.includes('"port"') ? ok(line) : console.log(line))));

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' };
createServer(async (req, res) => {
  const name = basename(req.url.split('?')[0]) || 'index.html';
  if (name === 'principal') {
    // Solo desde esta página: otra web abierta en el navegador no puede pedir la clave.
    const mine = req.method === 'POST' && req.headers.origin === `http://127.0.0.1:${port}`;
    return void res.writeHead(mine ? 200 : 403, { 'content-type': 'application/json' }).end(mine ? hello : '');
  }
  try {
    const body = readFileSync(at(`dist-web/${name}`));
    res.writeHead(200, { 'content-type': TYPES[extname(name)] ?? 'application/octet-stream', 'cache-control': 'no-store' }).end(body);
  } catch {
    res.writeHead(404).end();
  }
}).listen(port, '127.0.0.1', () => console.log(`http://127.0.0.1:${port}`));
