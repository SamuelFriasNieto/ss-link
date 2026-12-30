// PROTOTIPO (#544). Lo mismo que recorrido-3ds.mjs, con Pokémon Negro o Blanco: entra en la partida, anda, guarda y carga un
// estado, guarda dentro del juego, cierra, vuelve a abrir y mira que siga en el mismo sitio. Deja una imagen de cada paso.
// Uso: SS_ROM, SS_DATA (con una COPIA de la partida en saves/), SS_CORES y SS_RAW=1, y node recorrido-nds.mjs <motor> <carpeta de imágenes>
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';
const { WebSocket } = createRequire(import.meta.url)('ws');
const shots = process.argv[3];
mkdirSync(shots, { recursive: true });
const B = { START: 3, UP: 4, DOWN: 5, LEFT: 6, RIGHT: 7, A: 8, B: 0, X: 9 };
const saves = join(process.env.SS_DATA, 'saves');
const saved = () => {
  const f = readdirSync(saves).find((n) => n.endsWith('.sav'));
  return createHash('sha1')
    .update(readFileSync(join(saves, f)))
    .digest('hex')
    .slice(0, 8);
};
let failed = 0;
const check = (what, ok, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'bien' : 'MAL '}  ${what}${detail === '' ? '' : `: ${detail}`}`);
};

function png({ width, height, rgba }) {
  const lines = Buffer.alloc(height * (1 + width * 4));
  for (let y = 0; y < height; y++) rgba.copy(lines, y * (1 + width * 4) + 1, y * width * 4, (y + 1) * width * 4);
  const chunk = (name, data) => {
    const body = Buffer.concat([Buffer.from(name), data]);
    const [size, sum] = [Buffer.alloc(4), Buffer.alloc(4)];
    size.writeUInt32BE(data.length);
    sum.writeUInt32BE(crc32(body));
    return Buffer.concat([size, body, sum]);
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', head),
    chunk('IDAT', deflateSync(lines)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

let turn = 0;
async function open() {
  turn++;
  const p = spawn(process.argv[2], ['--engine'], { stdio: ['pipe', 'pipe', 'inherit'] });
  const exit = new Promise((r) => p.on('exit', r));
  const { port, token } = JSON.parse(await new Promise((r) => p.stdout.once('data', r)));
  const s = new WebSocket(`ws://127.0.0.1:${port}/${token}`);
  const seen = { plugins: new Map(), errors: [], sound: null, frames: 0 };
  const waiting = [];
  s.on('message', (raw) => {
    const n = raw.readUInt32LE(0);
    const m = JSON.parse(raw.subarray(4, 4 + n));
    if (m.t === 'frame') {
      seen.frames++;
      seen.picture = { width: m.width, height: m.height, rgba: raw.subarray(4 + n) };
      send({ t: 'frame-ack' });
    } else if (m.t === 'plugin') seen.plugins.set(m.id, (seen.plugins.get(m.id) ?? 0) + 1);
    else if (m.t === 'error') seen.errors.push(m.message);
    else if (m.t === 'audio' && seen.sound) {
      const b = raw.subarray(4 + n);
      for (let i = 0; i + 1 < b.length; i += 2) {
        const v = b.readInt16LE(i);
        seen.sound.n++;
        seen.sound.sum += v * v;
      }
    }
    for (const w of [...waiting])
      if (w.test(m)) {
        waiting.splice(waiting.indexOf(w), 1);
        w.ok(m);
      }
  });
  const send = (m) => {
    const b = Buffer.from(JSON.stringify(m));
    const h = Buffer.alloc(4);
    h.writeUInt32LE(b.length);
    s.send(Buffer.concat([h, b]));
  };
  const wait = (test, what) =>
    new Promise((ok, fail) => {
      const t = setTimeout(() => fail(new Error(`no llega: ${what} ${seen.errors}`)), 30000);
      waiting.push({
        test,
        ok: (m) => {
          clearTimeout(t);
          ok(m);
        },
      });
    });
  const session = wait((m) => m.t === 'session', 'session');
  const av = wait((m) => m.t === 'av', 'av');
  await new Promise((r) => s.on('open', r));
  const pulse = setInterval(() => send({ t: 'refresh', at: performance.now() }), 16);
  let id = 0;
  const drive = async (frames, buttons = [], touch) => {
    const mine = ++id;
    const at = (v, size) => Math.round((v / size) * 0xfffe - 0x7fff);
    const pointer = touch ? { x: at(touch[0], 256), y: at(192 + touch[1], 384), pressed: true } : { x: 0, y: 0, pressed: false };
    const done = wait((m) => m.t === 'driven' && m.id === mine, 'driven');
    send({ t: 'drive', id: mine, frames, state: { buttons: buttons.reduce((n, b) => n | (1 << B[b]), 0), pointer } });
    return (await done).game;
  };
  const tap = async (b, after = 60) => {
    await drive(6, [b]);
    return drive(after);
  };
  let shot = 0;
  const photo = (name) => writeFileSync(join(shots, `${turn}-${++shot}-${name}.png`), png(seen.picture));
  const game = {
    photo,
    seen,
    send,
    wait,
    drive,
    tap,
    session: await session,
    av: (await av).av,
    async close() {
      clearInterval(pulse);
      p.stdin.end();
      return exit;
    },
  };
  send({ t: 'playback', speed: 5, normalSound: true });
  let now = await drive(180);
  for (let i = 0; i < 90 && now.now.free !== true; i++) now = await tap(i % 2 ? 'A' : 'START', 40);
  await drive(60);
  photo('dentro');
  game.now = now;
  return game;
}
const place = (g) => g.now.place && `mapa ${g.now.place.mapId}, ${g.now.place.x}, ${g.now.place.y}`;
const party = (g) => (g.party?.mons ?? []).map((p) => `especie ${p.species}, nv. ${p.level}, PS ${p.hp}/${p.maxHp}`).join('; ') || g.party?.reason;

const g = await open();
check('reconoce el juego', g.session.level === 'exact', `${g.session.label} (${g.session.level})`);
const off = g.session.features.filter((f) => !f.available);
console.log(`      paneles: ${g.session.features.length - off.length} disponibles; sin: ${off.map((f) => f.id).join(', ') || 'ninguno'}`);
check('entra en la partida, con equipo', !!g.now.now.place && !!g.now.party.mons?.length, `${place(g.now)} | equipo: ${party(g.now)}`);
const before = place(g.now);
const text = g.wait((m) => m.t === 'plugin' && m.id === 'instant-text' && m.msg.on === true, 'texto instantáneo');
g.send({ t: 'plugin', id: 'instant-text', msg: { t: 'set', on: true } });
check('un plugin cambia código del juego (texto instantáneo)', (await text).msg.reason === null);
const states = g.wait((m) => m.t === 'state-done', 'estado');
g.send({ t: 'state', action: 'save', slot: 1 });
check('guarda un estado', (await states).ok);
let now;
for (const d of ['RIGHT', 'DOWN', 'LEFT', 'UP']) {
  await drive4(d);
  if (place(now) !== before) break;
}
async function drive4(d) {
  await g.drive(60, [d]);
  now = await g.drive(30);
}
check('anda', place(now) !== before, place(now));
g.photo('andando');
const back = g.wait((m) => m.t === 'state-done', 'carga');
g.send({ t: 'state', action: 'load', slot: 1 });
check('carga el estado', (await back).ok && place((now = await g.drive(30))) === before, place(now));
g.photo('estado-cargado');
for (const d of ['RIGHT', 'DOWN', 'LEFT', 'UP']) {
  await drive4(d);
  if (place(now) !== before) break;
}
const at = place(now);
const old = saved();
const told = g.wait((m) => m.t === 'saved', 'saved');
await g.tap('X', 90);
g.photo('menu');
await g.drive(10, [], [190, 93]); // Guardar, en la pantalla táctil
await g.drive(150);
g.photo('guardar');
for (let i = 0; i < 6 && saved() === old; i++) await g.tap('A', 200);
g.photo('guardado');
await told;
const fresh = saved();
check('guarda dentro del juego', fresh !== old, `${old} → ${fresh}`);
g.send({ t: 'playback', speed: 1, normalSound: true });
await g.drive(60);
g.seen.sound = { n: 0, sum: 0 };
const t = performance.now();
await g.drive(300);
const s = g.seen.sound,
  secs = (performance.now() - t) / 1000;
check(
  'suena',
  s.n > 0 && s.sum > 0,
  `${Math.round(s.n / 2 / secs)} muestras/s de ${Math.round(g.av.sampleRate)}, volumen medio ${Math.round(Math.sqrt(s.sum / s.n))}`,
);
check('los plugins hablan', g.seen.plugins.size > 0, [...g.seen.plugins].map(([k, v]) => `${k} ${v}`).join(', '));
check('sin errores', !g.seen.errors.length, g.seen.errors.join(' | '));
await g.close();
check('al cerrar no cambia la partida', saved() === fresh);
const again = await open();
check(
  'al abrir otra vez sigue donde se guardó',
  place(again.now) === at && party(again.now) === party(now),
  `${place(again.now)} (se guardó en ${at}) | equipo: ${party(again.now)}`,
);
await again.close();
console.log(failed ? `${failed} fallos` : 'todo bien');
process.exit(failed ? 1 : 0);
