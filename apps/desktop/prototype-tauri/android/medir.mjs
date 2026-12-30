// PROTOTIPO (#548). Prueba la app en un móvil de verdad sin tocarlo, por adb: abre el juego, carga siempre el mismo estado y mide
// lo que tarda el motor, cada cuánto sale una imagen y los huecos del sonido. Con --comparar, por turnos con y sin la ayuda de
// src-tauri/src/pace.rs, desde el mismo punto cada vez. Con --jugando, toca A en la
// pantalla mientras mide, y con --desde-cero cierra y abre el juego en cada turno: lo que no esté guardado se pierde. No guarda nada: cargar un estado no toca la partida.
// Uso: node medir.mjs --juego=<nombre> [--estado=1] [--velocidad=1] [--turnos=3] [--segundos=12] [--jugando] [--desde-cero] [--comparar] [--captura=<archivo.png>]
// El adb, en ADB si no está en el PATH. Con un juego ya abierto, usa ese.
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';

const text = (d) => ({ type: 'string', default: d });
const { values: o } = parseArgs({
  options: {
    juego: { type: 'string' },
    estado: { type: 'string' },
    velocidad: text('1'),
    turnos: text('3'),
    segundos: text('12'),
    'desde-cero': { type: 'boolean', default: false },
    jugando: { type: 'boolean', default: false },
    comparar: { type: 'boolean', default: false },
    captura: { type: 'string' },
  },
});
const APP = 'dev.sslink.prototype';
const PORT = 9333;
const adb = (...a) => execFileSync(process.env.ADB ?? 'adb', a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const prop = (n) => adb('shell', 'getprop', n);
const pace = (value) => adb('shell', 'setprop', 'debug.sslink.pace', `'${value}'`);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const gamePid = () =>
  adb('shell', 'ps -A -o PID,NAME')
    .split('\n')
    .map((l) => l.trim().split(/\s+/))
    .find(([, name]) => name === APP)?.[0];

async function until(what, read, ms = 40_000) {
  for (const end = Date.now() + ms; Date.now() < end; await wait(300)) {
    const v = await read().catch(() => null);
    if (v) return v;
  }
  throw new Error(`No llega: ${what}`);
}

/** La ventana de la app, por el protocolo de Chromium. */
async function connect() {
  const pages = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
  const socket = new WebSocket(pages.find((p) => p.type === 'page').webSocketDebuggerUrl);
  await new Promise((ok, no) => Object.assign(socket, { onopen: ok, onerror: () => no(new Error('la ventana no contesta')) }));
  let next = 0;
  const waiting = new Map();
  socket.onmessage = (e) => {
    const { id, result, error } = JSON.parse(e.data);
    waiting.get(id)?.(error ? { error } : result);
    waiting.delete(id);
  };
  const send = (method, params = {}) =>
    new Promise((done) => {
      waiting.set(++next, done);
      socket.send(JSON.stringify({ id: next, method, params }));
    });
  const run = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.error || r.exceptionDetails) throw new Error(r.error?.message ?? r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  };
  return { send, run, close: () => socket.close() };
}

const click = (selector, label) =>
  `(() => { const b = [...document.querySelectorAll(${JSON.stringify(selector)})].find((b) => ${label ? `b.textContent.trim() === ${JSON.stringify(label)}` : 'true'}); if (!b || b.disabled) return false; b.click(); return true; })()`;

/** Si alguien toca el móvil a la vez, el menú se cierra: se vuelve a abrir. */
async function loadState(app, slot) {
  await until(
    `el estado ${slot}: ¿está vacío ese hueco?`,
    async () => {
      if (!(await app.run(click(`.popover.states .slots button:nth-child(${slot})`)))) {
        await app.run(click('.menu > button[aria-label^="Estado"]'));
        return false;
      }
      return app.run(click('.popover.states .actions button', 'Cargar estado'));
    },
    8000,
  );
}

const chosenSpeed = (app) => app.run(`JSON.parse(localStorage['sslink.player'] ?? '{}').speed ?? 1`);
/** Con las teclas de la app, hasta llegar. */
async function setSpeed(app, wanted) {
  for (let i = 0, now = await chosenSpeed(app); now !== wanted; i++) {
    if (i > 20) throw new Error(`No hay velocidad ${wanted}`);
    const key = now > wanted ? { code: 'Comma', key: ',' } : { code: 'Period', key: '.' };
    for (const type of ['keyDown', 'keyUp']) await app.send('Input.dispatchKeyEvent', { type, ...key });
    await wait(150);
    now = await chosenSpeed(app);
  }
}

/** Corre en la ventana: apunta cuándo pinta una imagen y cuándo le llega sonido. */
const WATCH = (ms) => `new Promise((done) => {
  const port = MessagePort.prototype, canvas = CanvasRenderingContext2D.prototype, { postMessage } = port, { putImageData } = canvas;
  const sound = [], images = [];
  let painted = false, on = true;
  port.postMessage = function (m, ...rest) { if (m instanceof Int16Array) sound.push(performance.now()); return postMessage.call(this, m, ...rest); };
  canvas.putImageData = function (...a) { painted = true; return putImageData.apply(this, a); };
  const beat = (t) => { if (painted) images.push(t); painted = false; if (on) requestAnimationFrame(beat); };
  requestAnimationFrame(beat);
  setTimeout(() => {
    on = false;
    Object.assign(port, { postMessage });
    Object.assign(canvas, { putImageData });
    const gaps = (v) => v.slice(1).map((x, i) => x - v[i]);
    done({ ms: ${ms}, images: gaps(images), sound: gaps(sound) });
  }, ${ms});
})`;

/** Toca ese botón de la pantalla, una y otra vez, como un dedo. */
async function tap(app, button, ms) {
  const [x, y] = await app.run(
    `(() => { const r = document.querySelector('.touch-pad .${button}').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`,
  );
  for (const end = Date.now() + ms; Date.now() < end; await wait(330)) {
    await app.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    await wait(120);
    await app.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  }
}

const seconds = Number(o.segundos);
const fresh = o['desde-cero'];
let app;
let before;

async function open() {
  app?.close();
  if (fresh || !gamePid()) {
    if (!o.juego) throw new Error('Di qué juego hay que abrir con --juego=<nombre>');
    adb('shell', `am start -S -n ${APP}/.GamesActivity --es game '${o.juego.replaceAll("'", `'\\''`)}'`);
  }
  const pid = await until(`el juego «${o.juego}»: ¿está en la app, y la pantalla desbloqueada?`, async () => gamePid());
  adb('forward', `tcp:${PORT}`, `localabstract:webview_devtools_remote_${pid}`);
  app = await until('la ventana', connect);
  await until('el juego en marcha', async () => (await app.run(`window.sslinkDrive?.(0, { buttons: 0 }).then((r) => r.frame ?? 0)`)) > 30);
  before ??= await chosenSpeed(app);
  await setSpeed(app, Number(o.velocidad));
}

try {
  console.log(`${prop('ro.product.manufacturer')} ${prop('ro.product.model')} · Android ${prop('ro.build.version.release')} · ${prop('ro.soc.model')}`);
  if (!fresh) await open();
  const all = { sin: [], con: [] };
  for (let turn = 0; turn < Number(o.turnos); turn++)
    for (const mode of o.comparar ? ['sin', 'con'] : ['con']) {
      pace(mode === 'sin' ? 'off,log' : 'log');
      if (fresh) await open();
      if (o.estado) await loadState(app, Number(o.estado));
      if (!fresh) await wait(6000); // el motor lo mira cada 5 segundos
      adb('logcat', '-c');
      const [seen] = await Promise.all([app.run(WATCH(seconds * 1000)), o.jugando && tap(app, 'a', seconds * 1000)]);
      const lines = adb('logcat', '-d', '-v', 'raw')
        .split('\n')
        .filter((l) => l.includes('RITMO {'));
      seen.engine = lines.map((l) => JSON.parse(l.slice(l.indexOf('{')))).filter((l) => l.off === (mode === 'sin'));
      seen.speed = (await app.run(`window.sslinkDrive(0, { buttons: 0 })`)).speed?.real;
      all[mode].push(seen);
    }
  // Del móvil, y no de la ventana, que deja en blanco las pantallas del juego.
  if (o.captura) writeFileSync(o.captura, execFileSync(process.env.ADB ?? 'adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 1 << 26 }));

  const middle = (v) => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)]?.toFixed(1) ?? '?';
  for (const [mode, turns] of Object.entries(all).filter(([, t]) => t.length)) {
    const minutes = turns.reduce((a, t) => a + t.ms, 0) / 60_000;
    const over = (what, ms) => (turns.flatMap((t) => t[what]).filter((g) => g > ms).length / minutes).toFixed(1);
    const worst = (what) => Math.max(0, ...turns.flatMap((t) => t[what])).toFixed(0);
    const engine = turns.flatMap((t) => t.engine);
    const { adpf, rapidos } = engine.at(-1) ?? {};
    console.log(`${mode === 'sin' ? 'sin ayuda' : `con ${adpf ? 'ADPF' : `${rapidos} núcleos rápidos`}`}, a ${turns.map((t) => t.speed?.toFixed(2) ?? '?').join(' ')}×
  motor: ${middle(engine.map((e) => e.mediana))} ms, y una de cada cien, ${middle(engine.map((e) => e.p99))} ms o más; la peor, ${Math.max(0, ...engine.map((e) => e.peor))} ms
  imágenes: ${over('images', 25)} tarde por minuto (${turns.map((t) => t.images.filter((g) => g > 25).length).join(' ')}), ${over('images', 42)} paradas, la peor de ${worst('images')} ms
  sonido: ${over('sound', 50)} huecos de más de 50 ms por minuto, ${over('sound', 70)} de más de 70, el peor de ${worst('sound')} ms`);
  }
} finally {
  if (before !== undefined) await setSpeed(app, before).catch(() => {});
  app?.close();
  pace('');
  try {
    adb('forward', '--remove', `tcp:${PORT}`);
  } catch {
    /* no estaba */
  }
}
