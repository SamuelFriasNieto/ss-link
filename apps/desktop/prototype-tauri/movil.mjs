// PROTOTIPO (#544). El motor en Rust, sin ventana, en un móvil por adb (o en este PC, para comparar): entra en la partida y
// mide a 1x y a 5x. El PC solo manda los refrescos; el tiempo del motor lo cuenta el propio motor.
// Uso: node movil.mjs <adb|pc> <motor> <rom> <partida.sav> <carpeta de núcleos> [segundos por medida]
import { execFileSync, spawn } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const { WebSocket } = createRequire(import.meta.url)('ws');
const [where, motor, rom, sav, cores, seconds = '12'] = process.argv.slice(2);
const ADB = process.env.ADB ?? 'adb';
const adb = (...a) => execFileSync(ADB, a, { encoding: 'utf8', maxBuffer: 1 << 26 }).trim();
const DIR = '/data/local/tmp/ss-link';
let child;
let clean = () => {};
if (where === 'adb') {
  const prop = (n) => adb('shell', 'getprop', n);
  console.log(`${prop('ro.product.manufacturer')} ${prop('ro.product.model')} · Android ${prop('ro.build.version.release')} · ${prop('ro.soc.model')}`);
  adb('shell', `rm -rf ${DIR}/data && mkdir -p ${DIR}/data/saves`);
  if (!adb('shell', `ls ${DIR}/juego.nds 2>/dev/null || true`)) adb('push', rom, `${DIR}/juego.nds`);
  adb('push', sav, `${DIR}/data/saves/juego.sav`);
  adb('push', join(cores, 'melondsds_libretro_android.so'), `${DIR}/`);
  adb('push', motor, `${DIR}/motor`);
  // El TypeScript mira que exista el núcleo con su nombre de Windows; core.rs abre el .so.
  adb('shell', `chmod 755 ${DIR}/motor && touch ${DIR}/melondsds_libretro.dll`);
  child = spawn(ADB, ['shell', '-T', `cd ${DIR} && SS_ROM=${DIR}/juego.nds SS_DATA=${DIR}/data SS_CORES=${DIR} ./motor`], { stdio: ['pipe', 'pipe', 'pipe'] });
} else {
  const dir = mkdtempSync(join(tmpdir(), 'ss-motor-'));
  mkdirSync(join(dir, 'data/saves'), { recursive: true });
  copyFileSync(rom, join(dir, 'juego.nds'));
  copyFileSync(sav, join(dir, 'data/saves/juego.sav'));
  clean = () => rmSync(dir, { recursive: true, force: true });
  child = spawn(motor, ['--engine'], {
    env: { ...process.env, SS_ROM: join(dir, 'juego.nds'), SS_DATA: join(dir, 'data'), SS_CORES: cores },
    stdio: ['pipe', 'pipe', 'pipe'],
  });
}
let log = '';
const hello = await new Promise((ok, fail) => {
  const take = (d) => {
    log = (log + d).slice(-20000);
    if (/"t":"failure"/.test(log)) {
      console.log(log.slice(-3000));
      process.exit(1);
    }
    const m = /\{[^{}]*"token"[^{}]*\}/.exec(log);
    if (m) ok(JSON.parse(m[0]));
  };
  child.stdout.on('data', take);
  child.stderr.on('data', take);
  child.once('exit', (c) => fail(new Error(`el motor se ha cerrado (${c})\n${log}`)));
  setTimeout(() => fail(new Error(`el motor no dice nada\n${log}`)), 20000).unref();
});
child.once('exit', (c) => {
  console.log(`motor cerrado (${c})`);
  if (!done) {
    console.log(log.slice(-3000));
    process.exit(1);
  }
});
let done = false;
if (where === 'adb') adb('forward', `tcp:${hello.port}`, `tcp:${hello.port}`);

const socket = new WebSocket(`ws://127.0.0.1:${hello.port}/${hello.token}`);
const seen = { engine: [], counts: [], real: [], errors: [], frames: 0 };
let driven;
const send = (m) => {
  const b = Buffer.from(JSON.stringify(m));
  const h = Buffer.alloc(4);
  h.writeUInt32LE(b.length);
  socket.send(Buffer.concat([h, b]));
};
socket.on('message', (raw) => {
  const m = JSON.parse(raw.subarray(4, 4 + raw.readUInt32LE(0)));
  if (m.t === 'frame') {
    seen.engine.push(m.engineMs);
    seen.frames++;
    send({ t: 'frame-ack' });
  } else if (m.t === 'speed') {
    seen.real.push(m.real);
    seen.counts.push(m.counts);
  } else if (m.t === 'driven') driven?.(m);
  else if (m.t === 'error') seen.errors.push(m.message);
});
await new Promise((ok, fail) => {
  socket.on('open', ok);
  socket.on('error', fail);
});
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let next = performance.now();
const pace = () => {
  const now = performance.now();
  while (next <= now) next += 1000 / 60;
  send({ t: 'refresh', at: now });
  timer = setTimeout(pace, Math.max(0, next - performance.now()));
};
let timer = setTimeout(pace, 0);
const drive = (frames, buttons) =>
  new Promise((r) => {
    driven = r;
    send({ t: 'drive', id: 1, frames, state: { buttons, pointer: { x: 0, y: 0, pressed: false } } });
  });
await wait(3000);
send({ t: 'playback', speed: 5, normalSound: true });
let free = false;
const from = performance.now();
for (let i = 0; i < 90 && performance.now() - from < 90000 && !(free = (await drive(0, 0)).game?.now.free === true); i++) {
  await drive(8, i % 2 ? 1 << 8 : 1 << 3);
  await drive(40, 0);
}
console.log(`en la partida: ${free} (${Math.round((performance.now() - from) / 1000)} s)`);
const q = (v, p) => {
  const s = [...v].sort((a, b) => a - b);
  return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * p))].toFixed(1) : '-';
};
const heat = () => (where === 'adb' ? ` | batería ${Number(/^ +temperature: (\d+)/m.exec(adb('shell', 'dumpsys battery | head -20'))?.[1]) / 10} °C` : '');
for (const speed of (process.env.SPEEDS ?? '1,5').split(',').map(Number)) {
  send({ t: 'playback', speed, normalSound: true });
  await wait(3000);
  Object.assign(seen, { engine: [], counts: [], real: [], frames: 0 });
  await wait(Number(seconds) * 1000);
  const [a, b] = [seen.counts[0], seen.counts.at(-1)];
  const per = (k) => ((b[k] - a[k]) * 1000) / (b.at - a.at);
  console.log(
    `${speed}x: real ${seen.real
      .slice(1)
      .map((r) => r.toFixed(2))
      .join(
        ' ',
      )} | img/s ${(seen.frames / Number(seconds)).toFixed(1)} | motor p50 ${q(seen.engine, 0.5)} p95 ${q(seen.engine, 0.95)} p99 ${q(seen.engine, 0.99)} max ${q(seen.engine, 1)} ms | ms por s: núcleo ${per('coreMs').toFixed(0)} lecturas ${per('readMs').toFixed(0)} TS ${(per('busyMs') - per('coreMs') - per('readMs')).toFixed(0)} | fotogramas/s ${per('frames').toFixed(0)}${heat()}`,
  );
}
console.log('errores:', seen.errors);
clearTimeout(timer);
done = true;
child.stdin.end();
await new Promise((r) => {
  child.once('exit', r);
  setTimeout(r, 8000).unref();
});
if (where === 'adb') adb('forward', '--remove', `tcp:${hello.port}`);
clean();
process.exit(0);
