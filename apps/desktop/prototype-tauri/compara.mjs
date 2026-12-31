// PROTOTIPO (#544). Los dos motores, el de Node (el de la app de Electron) y el de Rust, con el mismo juego, la misma partida y
// las mismas teclas: compara en cada parada la memoria del juego, la imagen, el sonido, lo que lee el motor y lo que dicen los
// plugins, y al final los archivos que dejan. Cada motor corre varias veces (SS_PASADAS): lo que cambia entre pasadas del
// mismo motor no dice nada del otro. La DS se repite byte a byte; la 3DS no, y con pocas pasadas el azar parece una diferencia.
// Uso: SS_ROM, SS_SAV (con equipo y en el mapa; se copia) y SS_CORES, y node compara.mjs <motor.exe> <carpeta temporal vacía>
// Con SS_SEMILLA cambian las teclas al azar, y con SS_AZAR, cuántas tandas hay.
// SS_GUARDAR=x,y: dónde está «Guardar» en la pantalla táctil, que depende de la partida (190,93 en Blanco antes de la Pokédex y
// 62,141 después). SS_COMBATES=n: n combates con salvajes, con el reparto de experiencia y el tope de nivel puestos. Pide una
// partida guardada en la hierba, y que el primer movimiento haga daño. Solo en la DS.
import { build } from 'esbuild';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, cpSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { forQuickjs, quickjs } from './quickjs/plugin.ts';
const require = createRequire(import.meta.url);
const { WebSocket } = require('ws');

const [motor, out] = process.argv.slice(2);
const { SS_ROM: rom, SS_SAV: sav, SS_CORES: cores } = process.env;
const here = fileURLToPath(new URL('.', import.meta.url));
const ds = extname(rom) === '.nds';
const B = { B: 0, START: 3, UP: 4, DOWN: 5, LEFT: 6, RIGHT: 7, A: 8, X: 9 };
const button = (process.env.SS_GUARDAR ?? (ds ? '190,93' : '80,200')).split(',').map(Number);
const fights = Number(process.env.SS_COMBATES ?? 0);
const sha = (b) => createHash('sha1').update(b).digest('hex').slice(0, 12);
/**
 * El estado de un juego de DS, sin el bloque «GP3D» de melonDS ni la suma de control del final. En los dos motores, unos pocos
 * bytes de ese bloque valen 1 o 2 según la pasada. Lo que se ve al cargar el estado sí se compara.
 */
const steady = (b) => {
  const at = b.indexOf('GP3D');
  if (at < 0) throw new Error('El estado no lleva el bloque GP3D');
  return Buffer.from(b)
    .fill(0, at, at + b.readUInt32LE(at + 4))
    .fill(0, b.length - 4);
};

const fixed = {
  name: 'compara',
  setup(b) {
    b.onResolve({ filter: /\/stamp$/ }, () => ({ path: join(here, 'compara/dentro.ts') }));
    // La DS lee la hora del PC por su cuenta: aquí, una fija que avanza con el juego.
    b.onLoad({ filter: /src[\\/]core-clock\.ts$/ }, ({ path }) => {
      const code = readFileSync(path, 'utf8');
      const changed = code.replace(
        "{ melonds_start_time_mode: 'sync' }",
        "{ melonds_start_time_mode: 'absolute', melonds_start_time_absolute_year: '2026', melonds_start_time_absolute_month: '12', melonds_start_time_absolute_day: '30', melonds_start_time_absolute_hour: '12', melonds_start_time_absolute_minute: '0' }",
      );
      if (changed === code) throw new Error('Ha cambiado SYNCED_CLOCK');
      return { contents: changed, loader: 'ts' };
    });
  },
};
mkdirSync(join(here, 'dist-compara'), { recursive: true });
const common = { bundle: true, logLevel: 'warning', absWorkingDir: here, define: { __PRODUCT__: 'null' } };
const js = { node: join(here, 'dist-compara/node.cjs'), rust: join(here, 'dist-compara/quickjs.js') };
await Promise.all([
  build({
    ...common,
    platform: 'node',
    format: 'cjs',
    external: ['electron', 'koffi'],
    alias: { ws: dirname(require.resolve('ws/package.json')) },
    entryPoints: ['sidecar.ts'],
    plugins: [fixed],
    outfile: js.node,
  }),
  build({ ...common, ...forQuickjs, entryPoints: ['quickjs/engine.ts'], plugins: [fixed, quickjs], outfile: js.rust }),
]);

async function open(kind, data) {
  const env = { ...process.env, SS_ROM: rom, SS_DATA: data, SS_CORES: cores, SS_RAW: '1', SS_JS: js.rust };
  const p = kind === 'node' ? spawn(process.execPath, [js.node], { env }) : spawn(motor, ['--engine'], { env });
  let log = '';
  p.stderr.on('data', (d) => (log += d));
  const exit = new Promise((r) => p.on('exit', r));
  const { port, token } = JSON.parse(
    await new Promise((ok, fail) => {
      p.stdout.once('data', ok);
      void exit.then((code) => fail(new Error(`${kind}: el motor se ha cerrado al arrancar (${code}). ${log.slice(-600)}`)));
    }),
  );
  const s = new WebSocket(`ws://127.0.0.1:${port}/${token}`);
  const early = [];
  const waiting = [];
  s.on('message', (raw) => {
    const n = raw.readUInt32LE(0);
    const m = JSON.parse(raw.subarray(4, 4 + n));
    if (m.t === 'frame') m.image = sha(raw.subarray(4 + n));
    if (m.t === 'error') log += `error: ${m.message}\n`;
    const w = waiting.findIndex((x) => x.test(m));
    if (w >= 0) waiting.splice(w, 1)[0].ok(m);
    else if (m.t === 'session' || m.t === 'frame' || m.t === 'saved') early.push(m);
  });
  const send = (m) => {
    const b = Buffer.from(JSON.stringify(m));
    const h = Buffer.alloc(4);
    h.writeUInt32LE(b.length);
    s.send(Buffer.concat([h, b]));
  };
  const wait = (what, test) => {
    const i = early.findIndex(test);
    if (i >= 0) return Promise.resolve(early.splice(i, 1)[0]);
    return new Promise((ok, fail) => {
      const t = setTimeout(() => fail(new Error(`${kind}: no llega ${what}. ${log.slice(-600)}`)), 60000);
      waiting.push({
        test,
        ok: (m) => {
          clearTimeout(t);
          ok(m);
        },
      });
    });
  };
  const session = await wait('la sesión', (m) => m.t === 'session');
  const play = async (frames, { press = [], touch, memory = false } = {}) => {
    const at = (v, size) => Math.round((v / size) * 0xfffe - 0x7fff);
    const pointer = !touch
      ? { x: 0, y: 0, pressed: false }
      : ds
        ? { x: at(touch[0], 256), y: at(192 + touch[1], 384), pressed: true }
        : { x: at(40 + touch[0], 400), y: at(240 + touch[1], 480), pressed: true };
    const done = wait('la parada', (m) => m.t === 'quieto');
    send({ t: 'juega', frames, memory, state: { buttons: press.reduce((n, b) => n | (1 << B[b]), 0), pointer } });
    const q = await done;
    const picture = await wait('la imagen', (m) => m.t === 'frame' && m.at === q.at);
    return { ...q, image: picture.image };
  };
  return { send, wait, play, session, log: () => log, close: () => (p.stdin.end(), exit) };
}

const where = (q) => JSON.stringify(q.game.now.place);
/** Todo lo que se hace, y lo que queda apuntado en cada parada. `first`: solo hasta guardar el estado. */
async function run(kind, data, first = false) {
  if (base && !first) cpSync(base, data, { recursive: true });
  else {
    mkdirSync(join(data, 'saves'), { recursive: true });
    copyFileSync(sav, join(data, 'saves', `${basename(rom, extname(rom))}.sav`));
  }
  const started = performance.now();
  const g = await open(kind, data);
  const notes = [{ what: 'sesión', data: { session: JSON.stringify({ ...g.session, savedAt: null }) } }];
  let last;
  let since = []; // todas las órdenes desde la parada anterior: el motor solo cuenta lo de cada una
  const step = async (frames, how) => {
    since.push((last = await g.play(frames, how)));
    return last;
  };
  const note = async (what, memory = true) => {
    const q = await step(1, { memory });
    const all = (k) => sha(JSON.stringify(since.map((x) => x[k])));
    // Al arrancar, los paneles esperan a datos de la ROM, y el disco va a su ritmo: hasta la primera parada cuenta qué dicen, no cuándo.
    const said = since.flatMap((x) => x.said.map((p) => JSON.stringify(p)));
    const plugins = JSON.stringify(notes.length === 1 ? [...new Set(said)].sort() : said);
    const heard = { imágenes: all('image'), sonido: all('sound'), muestras: String(since.reduce((n, x) => n + x.samples, 0)), lecturas: all('game') };
    since = [];
    notes.push({
      what,
      battle: q.game.now.battle === true,
      data: {
        fotograma: q.at,
        sitio: where(q),
        equipo: JSON.stringify(q.game.party),
        lectura: JSON.stringify(q.game),
        imagen: q.image,
        ...heard,
        plugins,
        ...Object.fromEntries(Object.entries(q.memory).map(([k, v]) => [`memoria ${k}`, v])),
      },
    });
    return q;
  };
  const tap = async (b, after) => {
    await step(6, { press: [b] });
    await step(after);
  };
  await step(180);
  if (ds) {
    for (let i = 0; i < 90 && last.game.now.free !== true; i++) await tap(i % 2 ? 'A' : 'START', 40);
    if (last.game.now.free !== true) throw new Error(`No entra en la partida: ${JSON.stringify(last.game.now)}`);
  } else {
    for (let i = 0; first && i < 120 && !last.game.now.place; i++) await tap('A', 70);
    if (first && !last.game.now.place) throw new Error('No entra en la partida');
    for (let i = 0; first && i < 8; i++) await tap('B', 60); // el aviso de que la consola es otra
  }
  const state = async (action) => {
    const done = g.wait('el estado', (m) => m.t === 'state-done');
    g.send({ t: 'state', action, slot: 1 });
    notes.push({ what: `estado: ${action}`, data: { bien: String((await done).ok) } });
  };
  if (first) {
    await state('save');
    return void (await g.close());
  }
  if (base) await state('load');
  await note('dentro de la partida');
  g.send({ t: 'plugin', id: 'instant-text', msg: { t: 'set', on: true } });
  await step(30);
  await note('texto instantáneo puesto');
  await state('save');
  const walk = async () => {
    const from = where(last);
    for (const d of ['RIGHT', 'DOWN', 'LEFT', 'UP']) {
      await step(60, { press: [d] });
      await step(30);
      if (where(last) !== from) return;
    }
  };
  await walk();
  await note('anda');
  await state('load');
  await note('estado cargado');
  await walk();
  await tap('X', ds ? 90 : 150);
  await note('menú', false);
  await step(10, { touch: button });
  await step(ds ? 150 : 200);
  for (let i = 0; i < (ds ? 6 : 2); i++) await tap('A', ds ? 200 : 300);
  for (let i = 0; i < 3; i++) await tap('B', 60);
  await note('guarda dentro del juego');
  if (fights) {
    g.send({ t: 'plugin', id: 'exp-share', msg: { t: 'set', percent: 50 } });
    g.send({ t: 'plugin', id: 'exp-share', msg: { t: 'cap', offset: 0 } });
  }
  for (let n = 1; n <= fights; n++) {
    const before = JSON.stringify(last.game.party);
    for (let i = 0; i < 400 && last.game.now.battle !== true; i++) await step(24, { press: [i % 2 ? 'LEFT' : 'RIGHT'] });
    if (last.game.now.battle !== true) throw new Error('No sale ningún salvaje: ¿la partida está en la hierba?');
    await note(`combate ${n}: empieza`);
    await step(700);
    await note(`combate ${n}: elige`);
    await state('save');
    // Ataca con el primer movimiento hasta ganar. El motor deja de leer el combate a ratos: acaba cuando el mapa responde.
    const fight = async () => {
      for (let i = 1; i <= 40 && last.game.now.free !== true; i++) {
        for (let k = 0; k < 4; k++) await tap('A', 70);
        await note(`combate ${n}: pulsación ${i * 4}`);
      }
      if (last.game.now.free !== true) throw new Error('El combate no acaba');
    };
    await fight();
    if (JSON.stringify(last.game.party) === before) throw new Error('El combate acaba sin cambiar nada en el equipo');
    await state('load');
    await note(`combate ${n}: estado cargado`);
    if (last.game.now.battle !== true) throw new Error('El estado no vuelve al combate');
    await fight();
  }
  // Teclas al azar, siempre las mismas: pasa por donde caiga (menús, puertas, hierba, combates).
  let seed = Number(process.env.SS_SEMILLA ?? 7);
  const random = (n) => (seed = (seed * 48271) % 0x7fffffff) % n;
  const keys = ['UP', 'DOWN', 'LEFT', 'RIGHT', 'UP', 'DOWN', 'LEFT', 'RIGHT', 'A', 'A', 'B', 'X'];
  for (let i = 0; i < Number(process.env.SS_AZAR ?? 12); i++) {
    for (let k = 0; k < 12; k++) {
      await step(8 + random(30), { press: [keys[random(keys.length)]] });
      await step(6);
    }
    await note(`teclas al azar ${i + 1}`, i % 3 === 2);
  }
  const code = await g.close();
  const files = {};
  const list = (d, at = '') => {
    for (const f of readdirSync(join(d, at), { withFileTypes: true })) {
      const p = at ? `${at}/${f.name}` : f.name;
      if (f.isDirectory()) list(d, p);
      else {
        const b = readFileSync(join(d, p));
        files[p] = sha(ds && p.endsWith('.state') ? steady(b) : b);
      }
    }
  };
  list(data);
  if (files[`saves/${basename(rom, extname(rom))}.sav`] === sha(readFileSync(sav))) throw new Error('No ha guardado dentro del juego: ¿SS_GUARDAR?');
  notes.push({ what: 'archivos al cerrar', data: { ...files, salida: String(code) } });
  writeFileSync(`${data}.json`, JSON.stringify(notes));
  return { notes, log: g.log(), secs: ((performance.now() - started) / 1000).toFixed(0), frames: last.at };
}

/** Un dato, en todas las pasadas de cada motor. Solo es del motor si cada uno se repite y no coinciden. */
function judge(node, rust) {
  const [a, b] = [new Set(node), new Set(rust)];
  if (a.size === 1 && b.size === 1) return node[0] === rust[0] ? 'igual' : 'distinto';
  return [...a].some((x) => b.has(x)) ? 'cambia solo' : 'sin conclusión';
}

// Azahar arranca la consola con un número al azar que no se puede elegir; un estado lo lleva dentro. Así que en la 3DS las
// pasadas parten todas de la misma carpeta y del mismo estado, que hace antes el motor de Node.
let base = null;
if (!ds) {
  await run('node', join(out, 'antes'), true);
  base = join(out, 'antes');
}
const names = Array.from({ length: Number(process.env.SS_PASADAS ?? (ds ? 2 : 6)) }, (_, i) => [`node-${i + 1}`, `rust-${i + 1}`]).flat();
const runs = {};
const queue = [...names];
await Promise.all(
  Array.from({ length: 4 }, async () => {
    for (let n; (n = queue.shift());) runs[n] = await run(n.split('-')[0], join(out, n));
  }),
);
for (const n of names)
  console.log(`${n}: ${runs[n].frames} fotogramas en ${runs[n].secs} s${/error|panic/i.test(runs[n].log) ? `\n  ${runs[n].log.slice(-500)}` : ''}`);
let failed = 0;
const total = {};
runs['node-1'].notes.forEach(({ what }, i) => {
  const of = (kind) => names.filter((n) => n.startsWith(kind)).map((n) => runs[n].notes[i]);
  const [node, rust] = [of('node'), of('rust')];
  const all = [...node, ...rust];
  if (all.some((x) => x?.what !== what)) throw new Error(`Las pasadas no hacen lo mismo en «${what}»`);
  const found = {};
  for (const k of new Set(all.flatMap((x) => Object.keys(x.data)))) {
    const verdict = judge(
      node.map((x) => x.data[k]),
      rust.map((x) => x.data[k]),
    );
    total[verdict] = (total[verdict] ?? 0) + 1;
    if (verdict === 'distinto' || (ds && verdict !== 'igual')) failed++; // la DS se repite: si algo cambia solo, es un fallo
    if (verdict !== 'igual') (found[verdict] ??= []).push(k);
  }
  const says = Object.entries(found).map(([v, ks]) => `${v}: ${ks.length > 6 ? `${ks.slice(0, 6).join(', ')} y ${ks.length - 6} más` : ks.join(', ')}`);
  console.log(`  ${what}${all[0].data.sitio ? ` ${all[0].data.sitio}` : ''}${all[0].battle ? ' en combate' : ''}: ${says.join(' | ') || 'igual'}`);
});
console.log(
  `datos: ${Object.entries(total)
    .map(([v, n]) => `${n} ${v}`)
    .join(', ')}`,
);

// Cada motor abre lo que ha dejado el otro, la partida y el estado: es lo que le pasará a quien ya usa la app.
console.log('');
async function reopen(kind, from) {
  const data = join(out, `${kind}-abre-${from}`);
  cpSync(join(out, `${from}-1`), data, { recursive: true });
  const g = await open(kind, data);
  await g.play(300);
  const done = g.wait('el estado', (m) => m.t === 'state-done');
  g.send({ t: 'state', action: 'load', slot: 1 });
  const ok = (await done).ok;
  const q = await g.play(60, { memory: true });
  await g.close();
  return { ok, saved: String(g.session.savedAt !== null), image: q.image, sound: q.sound, game: JSON.stringify(q.game), memory: JSON.stringify(q.memory) };
}
const pairs = [
  ['node', 'node'],
  ['rust', 'node'],
  ['node', 'rust'],
  ['rust', 'rust'],
];
const got = await Promise.all(pairs.map(([k, f]) => reopen(k, f)));
got.forEach((r, i) => {
  const other = Object.keys(r).filter((k) => r[k] !== got[0][k]);
  // La memoria y el sonido de la 3DS cambian solos de una pasada a otra.
  if (!r.ok || other.some((k) => ds || !['memory', 'sound'].includes(k))) failed++;
  console.log(
    `${pairs[i][0]} abre lo de ${pairs[i][1]}: ${r.ok ? 'carga el estado' : 'NO CARGA el estado'}${other.length ? `, distinto en ${other.join(', ')}` : i ? ', y todo sale igual' : ''}`,
  );
});
const unsure = total['sin conclusión'];
console.log(
  failed
    ? `\n${failed} diferencias entre los motores`
    : `\nlos dos motores hacen lo mismo${unsure ? `, menos en ${unsure} datos que no se pueden comparar porque cambian en cada pasada` : ''}`,
);
process.exit(failed ? 1 : 0);
