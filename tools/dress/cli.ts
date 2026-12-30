// Uso: tsx dress/cli.ts <escenario> <rom> <partida> <carpeta de capturas>
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { isUnavailable } from '@ss-link/core';
import { BATTLE, REPEL } from '@ss-link/family-pokemon';
import { traveller } from '../n3ds/travel';
import { closeGame, type Game3ds, play } from '../n3ds/play';
import { hex, kit, type Kit, type Look, LOOKS, variant } from './kit';

const [name, rom, sav, dir] = process.argv.slice(2);
const log = (s: string) => console.log(`[${((Date.now() - began) / 1000).toFixed(0)}s] ${s}`);
const began = Date.now();

/** Uno tras otro, vestidos distintos, hasta `most`: cuánto queda y si el juego sigue. */
async function fill(game: Game3ds, k: Kit, looks: readonly (readonly [Look, number])[], shot: string) {
  log(`antes: ${k.room()} · 5d ${k.model(0x5d).free} · del jugador ${k.playerHeaps()} · libres ${k.field().free}`);
  for (const [i, [look, mark]] of looks.entries()) {
    const at = await k.spawn(i, (i % 4) - 2, i < 4 ? 1 : 2, look, mark);
    const frames = await k.loaded();
    await game.run(20);
    const drawn = k.friends().filter((c) => !c.bare).length;
    log(
      `${i + 1} (${look.girl ? 'chica' : 'chico'}, piezas ${mark}): ${hex(at)} en ${frames} · dibujados ${drawn} · ${k.room()} · 5d ${k.model(0x5d).free} · jugador ${k.playerHeaps()} · vivo ${await k.alive()}`,
    );
  }
  game.shot(shot);
}
const mixed = Array.from({ length: 7 }, (_, i) => [variant(i % 2 ? LOOKS.girl1 : LOOKS.red, i), 0] as const);

/** Siete vestidos distintos alrededor del jugador, con lo que gasta cada uno. */
async function seven(game: Game3ds, k: Kit, shot: string) {
  const state = () => `5a ${k.plain().free}/${k.plain().largest} · 5d ${k.model(0x5d).free}/${k.model(0x5d).largest} · ${k.room()}`;
  log(`antes: ${state()} · personajes ${k.field().characters.length} · libres ${k.field().free}`);
  for (let i = 0; i < 7; i++) {
    const { at, frames } = await k.dressed(i, (i % 4) - 2, i < 4 ? 1 : 2, variant([LOOKS.girl1, LOOKS.red, LOOKS.girl3, LOOKS.full][i % 4], i));
    await game.run(30);
    log(`${i + 1}: ${hex(at)} en ${frames} · dibujados ${k.friends().filter((c) => !c.bare).length} · ${state()} · vivo ${await k.alive()}`);
    game.shot(shot);
  }
}
const onMap = (k: Kit) => {
  try {
    return !!k.field();
  } catch {
    return false;
  }
};
const crowd = async (k: Kit, count = 7) => {
  const looks = Array.from({ length: count }, (_, i) => variant([LOOKS.girl1, LOOKS.red, LOOKS.girl3, LOOKS.full][i % 4], i));
  const ats: number[] = [];
  for (const [i, look] of looks.entries()) {
    ats.push((await k.dressed(i, (i % 4) - 2, i < 4 ? 1 : 2, look)).at);
    if (process.env.DETAIL) log(`   ${i + 1}: ${status(k)}`);
  }
  return { looks, ats };
};
const status = (k: Kit) =>
  `5a ${k.plain().free}/${k.plain().largest} · 5d ${k.model(0x5d).free} · ${k.room()} · amigos ${k.friends().length}, dibujados ${k.friends().filter((c) => !c.bare).length} · huecos ${k
    .slots()
    .map((s) => `${s.request}${s.state}`)
    .join(' ')} · jugador ${k.playerHeaps()}`;
async function saveWith(game: Game3ds, k: Kit, count: number) {
  await crowd(k, count);
  const before = game.emu.saveRam()!.slice();
  await game.press('X', 120);
  await game.touch([60, 180], 200);
  game.shot('save-0');
  log(`en la pregunta: ${status(k)} · vivo ${await k.alive()}`);
  for (let i = 0; i < 8; i++) {
    await game.press('A', 100);
    log(`   A ${i + 1}: 5d ${k.model(0x5d).free} · cambia ${Buffer.compare(before, game.emu.saveRam()!) !== 0}`);
    if (i < 4) game.shot(`save-${i + 1}`);
  }
  log(`al final: ${status(k)} · vivo ${await k.alive()}`);
  writeFileSync(`${dir}/guardada.main`, game.emu.saveRam()!);
}
/** Lo mínimo que llega a quedar libre en cada montón, mirado en cada fotograma: total y trozo más grande. */
function lows(game: Game3ds, k: Kit) {
  const ids = [0x5d, 0x14b, 0x14c, 0x14d];
  const at = ids.map((id) => Number([...k.heaps().keys()].find((h) => h.startsWith(`${hex(id)}@`))!.split('@')[1]));
  let low = ids.map(() => [Infinity, Infinity]);
  game.onFrame(() =>
    at.forEach((heap, i) => {
      if (k.u32(heap) !== 0x45585048) return;
      let [free, largest] = [0, 0];
      for (let b = k.u32(heap + 0x24)!, n = 0; b && n < 500; b = k.u32(b + 0x0c)!, n++) {
        const size = k.u32(b + 4)!;
        free += size;
        largest = Math.max(largest, size);
      }
      low[i] = [Math.min(low[i][0], free), Math.min(low[i][1], largest)];
    }),
  );
  return () => {
    const out = ids.map((id, i) => `${id.toString(16)} ${low[i].join('/')}`).join(' · ');
    low = ids.map(() => [Infinity, Infinity]);
    return out;
  };
}
/** Lo que gasta el juego él solo, sin ningún amigo. */
async function alone(game: Game3ds, k: Kit) {
  const repel = game.cap.get(REPEL);
  if (!isUnavailable(repel)) game.onFrame(() => void repel.apply('all'));
  const low = lows(game, k);
  await game.run(30);
  log(`quieto: ${low()}`);
  await game.press('X', 120);
  log(`menú: ${low()}`);
  await game.touch([60, 180], 200);
  for (let i = 0; i < 4; i++) {
    await game.press('A', 100);
    log(`guardar ${i}: ${low()}`);
  }
  for (let i = 0; i < 4; i++) await game.press('B', 60);
  const trip = traveller(game);
  await game.run(30);
  low();
  await trip.toShop();
  log(`andando a Pueblo Acuarela: ${low()}`);
  await trip.goTo(10);
  await game.run(120);
  log(`entrar en la tienda: ${low()}`);
  await trip.held(['RIGHT'], () => false, 120);
  await game.press('A', 100);
  await game.press('A', 100);
  log(`tendero: ${low()}`);
  game.shot('alone');
}
/** Andando a la zona de al lado y de vuelta, con esos. Para en cuanto el juego no contesta. */
async function cross(game: Game3ds, k: Kit, looks: readonly (Look | null)[]) {
  const repel = game.cap.get(REPEL);
  if (!isUnavailable(repel)) game.onFrame(() => void repel.apply('all'));
  for (const [i, look] of looks.entries()) {
    if (look) await k.dressed(i, (i % 4) - 2, i < 4 ? 1 : 2, look);
    else await k.spawn(i, i - 2, 1, null);
  }
  await game.run(60);
  const trip = traveller(game);
  log(`con ${looks.length}: ${status(k)}`);
  for (const way of ['DOWN', 'UP', 'DOWN', 'UP']) {
    const from = trip.at().mapId;
    await trip.held([way, 'B'], () => trip.at().mapId !== from, 500);
    await game.run(60);
    const alive = await k.alive();
    log(`${from} → ${trip.at().mapId}: ${status(k)} · vivo ${alive}`);
    if (!alive) return;
  }
  game.shot('cross');
}
const inMap = (map: number) => async (game: Game3ds, k: Kit) => {
  const repel = game.cap.get(REPEL);
  if (!isUnavailable(repel)) game.onFrame(() => void repel.apply('all'));
  const trip = traveller(game);
  await trip.toShop();
  log(`llega a ${map}: ${await trip.goTo(map)} (${JSON.stringify(trip.at())})`);
  await game.run(120);
  await seven(game, k, `map-${map}`);
};

const scenarios: Record<string, (game: Game3ds, k: Kit) => Promise<void>> = {
  async dump(_, k) {
    for (const [name, at, size] of [
      ['code', 0x100000, 0x4a0000],
      ['field', k.code(), 0x100000],
    ] as const) {
      const all = new Uint8Array(size);
      for (let o = 0; o < size; o += 0x1000) {
        const part = k.raw(at + o, 0x1000);
        if (part) all.set(part, o);
      }
      writeFileSync(`${dir}/${name}-${at.toString(16)}.bin`, all);
      log(`${name} en ${hex(at)}`);
    }
  },
  seven: (game, k) => seven(game, k, 'seven'),
  m172: inMap(172),
  m211: inMap(211),
  m67: inMap(67),
  m222: inMap(222),
  alone,
  crossGirl: (game, k) => cross(game, k, [LOOKS.girl1]),
  crossBoy: (game, k) => cross(game, k, [LOOKS.red]),
  crossGirls: (game, k) => cross(game, k, [LOOKS.girl1, LOOKS.girl3, variant(LOOKS.girl1, 4)]),
  crossBoys: (game, k) => cross(game, k, [LOOKS.red, LOOKS.full, variant(LOOKS.red, 4)]),
  crossRival: (game, k) => cross(game, k, [null, null, null]),
  cross4: (game, k) =>
    cross(
      game,
      k,
      Array.from({ length: 4 }, (_, i) => variant([LOOKS.girl1, LOOKS.red, LOOKS.girl3, LOOKS.full][i % 4], i)),
    ),
  cross5: (game, k) =>
    cross(
      game,
      k,
      Array.from({ length: 5 }, (_, i) => variant([LOOKS.girl1, LOOKS.red, LOOKS.girl3, LOOKS.full][i % 4], i)),
    ),
  /** Solo chicos: sin lo que gasta la primera chica, caben más con la misma memoria libre. */
  crossB6: (game, k) =>
    cross(
      game,
      k,
      Array.from({ length: 6 }, (_, i) => variant(LOOKS.red, i)),
    ),
  /** Todos los montones de la consola, y cuánto le queda a cada uno con cada chico más. */
  async every(game, k) {
    const heaps: number[] = [];
    for (const [from, to] of [
      [0x08000000, 0x0a000000],
      [0x14000000, 0x15800000],
    ])
      for (let at = from; at < to; at += 0x1000) {
        const page = k.raw(at, 0x1000);
        if (!page) continue;
        const v = new DataView(page.buffer, page.byteOffset, page.length);
        for (let o = 0; o < 0x1000; o += 4) if (v.getUint32(o, true) === 0x45585048) heaps.push(at + o);
      }
    log(`${heaps.length} montones`);
    const free = () =>
      heaps.map((h) => {
        let [sum, most] = [0, 0];
        for (let b = k.u32(h + 0x24) ?? 0, n = 0; b && n < 3000; b = k.u32(b + 0x0c) ?? 0, n++) {
          if (((k.u32(b) ?? 0) & 0xffff) !== 0x4652) break;
          sum += k.u32(b + 4)!;
          most = Math.max(most, k.u32(b + 4)!);
        }
        return [sum, most];
      });
    const rows = [free()];
    for (let i = 0; i < 6; i++) {
      await k.dressed(i, (i % 4) - 2, i < 4 ? 1 : 2, variant(LOOKS.red, i));
      await game.run(30);
      rows.push(free());
    }
    heaps.forEach((h, i) => {
      if (rows[0][i][0] !== rows[6][i][0]) log(`${hex(k.u32(h + 0x50))}@${hex(h)}: ${rows.map((r) => r[i].join('/')).join(' → ')}`);
    });
  },
  crossSix: (game, k) =>
    cross(
      game,
      k,
      Array.from({ length: 6 }, (_, i) => variant([LOOKS.girl1, LOOKS.red, LOOKS.girl3, LOOKS.full][i % 4], i)),
    ),
  /** Tres con la misma ropa, uno con la del jugador, y todos andando en el sitio. */
  async twins(game, k) {
    const mine = k.own();
    for (let i = 0; i < 3; i++) await k.dressed(i, i - 2, 1, LOOKS.girl1);
    log(`tres iguales: ${status(k)}`);
    await k.dressed(3, 1, 1, mine);
    await k.dressed(4, 2, 1, LOOKS.girl3);
    await game.run(60);
    log(`y uno como el jugador: ${status(k)}`);
    game.shot('twins-0');
    const go = (action: number, facing: number) => k.commands.update(k.friends().map((who) => ({ who, position: who.position, facing, action })));
    for (const [i, [action, facing]] of [
      [26, 3],
      [27, 2],
      [77, 1],
    ].entries()) {
      log(`acción ${action}: ${go(action, facing)}`);
      await game.run(6);
      game.shot(`twins-${i + 1}`);
      await game.run(30);
    }
    log(`${status(k)} · vivo ${await k.alive()}`);
  },
  /** Los siete pedidos seguidos, sin esperar a cada uno. */
  async together(game, k) {
    const looks = Array.from({ length: 7 }, (_, i) => variant([LOOKS.girl1, LOOKS.red, LOOKS.girl3, LOOKS.full][i % 4], i));
    let frames = 0;
    game.onFrame(() => frames++);
    const entries: number[] = [];
    for (const look of looks) entries.push((await k.requestWith(look, 1)).entry);
    log(`pedidos en ${frames} fotogramas`);
    await k.loaded();
    log(`cargados en ${frames}`);
    for (const entry of entries) if (entry) k.write(entry + 0x10, Uint8Array.of(255, 255, 255, 255));
    for (const [i, look] of looks.entries()) await k.spawn(i, (i % 4) - 2, i < 4 ? 1 : 2, look, 0, 0, true);
    log(`creados en ${frames}`);
    await game.run(60);
    log(`${status(k)} · vivo ${await k.alive()}`);
    game.shot('together');
  },
  /** Con seis, casi en el margen: las pantallas del menú, cruzar de zona y guardar allí. */
  async live(game, k) {
    const repel = game.cap.get(REPEL);
    if (!isUnavailable(repel)) game.onFrame(() => void repel.apply('all'));
    await crowd(k, 6);
    await game.run(60);
    log(`con seis: ${status(k)}`);
    const spots = [
      [60, 60],
      [160, 60],
      [260, 60],
      [60, 120],
      [160, 120],
      [260, 120],
    ] as const;
    for (const [i, spot] of spots.entries()) {
      await game.press('X', 90);
      if (i === 0) game.shot('live-menu');
      await game.touch(spot, 200);
      game.shot(`live-${i}`);
      const covered = !onMap(k);
      for (let b = 0; b < 8; b++) await game.press('B', 60);
      await game.run(60);
      log(`pantalla ${i}: tapaba el mapa ${covered} · ${onMap(k) ? status(k) : 'sin mapa'} · vivo ${await k.alive()}`);
    }
    const trip = traveller(game);
    await trip.toShop();
    log(`al otro lado (${trip.at().mapId}): ${status(k)} · vivo ${await k.alive()}`);
    game.shot('live-calle');
  },
  crowd: (game, k) => fill(game, k, mixed, 'crowd'),
  /** El pelo de las chicas: tal cual, con la marca cambiada ya cargada, y cambiada mientras carga. */
  async hair(game, k) {
    await k.spawn(1, -2, 1, LOOKS.girl1, 0);
    log(`tal cual: cargado en ${await k.loaded()}`);
    const late = variant(LOOKS.girl1, 1);
    await k.request(late, 0);
    log(`marca al final: cargado en ${await k.loaded()}`);
    k.remark(0, 1);
    log(JSON.stringify(k.slots()));
    log(`${hex(await k.spawn(2, -1, 1, late, 1, 0, true))}`);
    await game.run(40);
    game.shot('hair-1');
    const early = variant(LOOKS.girl1, 2);
    await k.request(early, 0);
    await game.run(2);
    k.remark(0, 1);
    log(`${JSON.stringify(k.slots())}`);
    log(`marca al principio: ${hex(await k.spawn(3, 1, 1, early, 1, 0, true))} cargado en ${await k.loaded()} · ${k.room()} · jugador ${k.playerHeaps()}`);
    await game.run(40);
    game.shot('hair-2');
    await k.spawn(4, 2, 1, variant(LOOKS.girl1, 3), 1);
    log(`del jugador: ${await k.loaded()} · jugador ${k.playerHeaps()} · vivo ${await k.alive()}`);
    await game.run(40);
    game.shot('hair-3');
  },
  /** Forzando cada cosa por separado: hueco -1 (lo de siempre) y 1. */
  async force(game, k) {
    const near = [...k.heaps()].filter(([id]) => /^0x(5d|14[a-f])@/.test(id));
    log(
      `envoltorios ${k
        .wrappers()
        .map((w) => `${hex(w)} → ${hex(k.u32(w + 4))}`)
        .join(' · ')} · ${near.map(([id, h]) => `${id} ${h.free}`).join(' · ')}`,
    );
    for (const [i, index] of [-1, 1].entries()) {
      const look = variant(LOOKS.girl1, i + 1);
      const { entry } = await k.requestWith(look, index);
      const frames = await k.loaded();
      log(`hueco ${index}: ${hex(entry)} cargado en ${frames}`);
      if (index >= 0) k.write(entry + 0x10, Uint8Array.of(255, 255, 255, 255));
      log(`   ${hex(await k.spawn(i + 1, i - 2, 1, look, 0, 0, true))} · ${k.room()} · jugador ${k.playerHeaps()} · vivo ${await k.alive()}`);
      await game.run(40);
      game.shot(`force-${i}`);
    }
  },
  /** Qué gasta cada paso (cargar, crear) y si se puede cargar en el otro montón: 0, los de siempre; 1, los dos en el segundo. */
  async heap(game, k) {
    const free = () => [0x5d, 0x14b, 0x14c, 0x14d].map((id) => k.model(id).free);
    let last = free();
    const spent = () => {
      const now = free();
      const out = now.map((n, i) => last[i] - n).join(' / ');
      last = now;
      return out;
    };
    const [a, b] = k.wrappers();
    for (const w of [a, b]) log(`${hex(w)}: ${[0, 4, 8].map((o) => hex(k.u32(w + o))).join(' ')}`);
    for (const [i, heaps] of [
      [a, b],
      [a, b],
      [b, b],
      [b, b],
    ].entries()) {
      const look = variant(i % 2 ? LOOKS.red : LOOKS.girl1, i + 1);
      const { entry } = await k.requestWith(look, 1, heaps);
      const frames = await k.loaded();
      k.write(entry + 0x10, Uint8Array.of(255, 255, 255, 255));
      log(`${look.girl ? 'chica' : 'chico'} en ${heaps[0] === a ? 'los de siempre' : 'el segundo'}: cargar (${frames}) gasta 5d/14b/14c/14d ${spent()}`);
      await k.spawn(i, i - 2, 1, look, 0, 0, true);
      await game.run(60);
      log(`   crear gasta ${spent()} · vivo ${await k.alive()}`);
      game.shot(`heap-${i}`);
    }
  },
  /** Quitar a alguien y soltar su ropa después, doce veces: si la memoria vuelve, no se pierde nada. */
  async cycle(game, k) {
    await k.dressed(9, 3, 1, LOOKS.girl1);
    await game.run(60);
    log(`con uno fijo: ${status(k)}`);
    for (let i = 0; i < 12; i++) {
      const look = variant(i % 2 ? LOOKS.red : LOOKS.girl3, i);
      const { at } = await k.dressed(1, -1, 1, look);
      await game.run(30);
      await k.remove(at);
      await game.run(60);
      await k.release(look, 0);
      await game.run(30);
      log(`${i + 1}: ${status(k)} · vivo ${await k.alive()}`);
    }
    game.shot('cycle');
  },
  /** Un combate con los siete en el mapa; al volver se pide otra vez su ropa, sin quitar a nadie. */
  async battle(game, k) {
    const battle = game.cap.get(BATTLE);
    if (isUnavailable(battle)) throw new Error(battle.reason);
    const fighting = () => !isUnavailable(battle.read());
    const { looks } = await crowd(k);
    await game.run(60);
    log(`antes: ${status(k)}`);
    for (let i = 0; i < 160 && !fighting(); i++) await game.press(i % 2 ? 'LEFT' : 'RIGHT', 35, 38);
    log(`en combate: ${fighting()}`);
    for (let i = 0; i < 60 && !onMap(k); i++) await game.touch([160, 223], 60);
    await game.run(200);
    log(`de vuelta: ${status(k)}`);
    game.shot('battle-1');
    for (const look of looks) {
      const { entry } = await k.requestWith(look, 1);
      const frames = await k.loaded();
      if (entry) k.write(entry + 0x10, Uint8Array.of(255, 255, 255, 255));
      log(`   pedida: ${hex(entry)} en ${frames}`);
    }
    await game.run(60);
    log(`vestidos: ${status(k)} · vivo ${await k.alive()}`);
    game.shot('battle-2');
    // Ya con su ropa cargada, se quita a los que no se dibujan y se crean otra vez: la función del juego carga su modelo.
    for (const c of k.friends().filter((c) => c.bare)) {
      await k.remove(c.at);
      await game.run(10);
      const i = c.id - 0x8000;
      await k.spawn(i, (i % 4) - 2, i < 4 ? 1 : 2, looks[i], 0, 0, true);
    }
    await game.run(60);
    log(`rehechos: ${status(k)} · vivo ${await k.alive()}`);
    game.shot('battle-3');
  },
  /** Por una puerta y de vuelta. */
  async door(game, k) {
    const repel = game.cap.get(REPEL);
    if (!isUnavailable(repel)) game.onFrame(() => void repel.apply('all'));
    const trip = traveller(game);
    await trip.toShop();
    await crowd(k);
    await game.run(60);
    log(`en la calle: ${status(k)}`);
    log(`entra: ${await trip.goTo(10)}`);
    await game.run(200);
    log(
      `dentro: ${status(k)} · sistema ${hex(k.system())} · envoltorios ${k.wrappers().map(hex).join(' ')} · cargador ${k.parts().map(hex).join(' ')} · ${JSON.stringify(k.field().characters.map((c) => [c.id, c.model]))}`,
    );
    game.shot('door-0');
    await crowd(k, 5);
    await game.run(60);
    log(`dentro, vestidos: ${status(k)} · vivo ${await k.alive()}`);
    game.shot('door-in');
    await trip.held(['LEFT'], () => trip.at().mapId !== 10, 300);
    await game.run(200);
    log(`fuera (${trip.at().mapId}): ${status(k)} · vivo ${await k.alive()}`);
    game.shot('door-out');
  },
  /** Guardar con los siete delante. La copia guardada se abre después con `count`. */
  save: (game, k) => saveWith(game, k, 7),
  save3: (game, k) => saveWith(game, k, 3),
  save4: (game, k) => saveWith(game, k, 4),
  save5: (game, k) => saveWith(game, k, 5),
  save6: (game, k) => saveWith(game, k, 6),
  async count(game, k) {
    log(`en la partida: ${JSON.stringify(k.field().characters.map((c) => c.id))} · ${status(k)}`);
    log(`ropa del jugador: ${k.own().words.map(hex).join(' ')}`);
    game.shot('count');
  },
  /** Tres con las piezas del jugador, que solo tiene dos huecos. */
  third: (game, k) =>
    fill(
      game,
      k,
      [1, 2, 3].map((n) => [variant(LOOKS.girl1, n), 1] as const),
      'third',
    ),
  async basics(game, k) {
    for (const [n, at] of Object.entries({ boy: 0x12ea10, girl: 0x12ed30, loader: 0x46f3f4, copy: 0x46e1bc, compare: 0x4681c4 }))
      log(
        `${n} ${hex(at)}: ${[0, 4, 8, 12, 16, 20]
          .map((o) =>
            k
              .u32(at + o)!
              .toString(16)
              .padStart(8, '0'),
          )
          .join(' ')}`,
      );
    for (const [n, o] of Object.entries({ request: 0x52428, release: 0x5250c, runner: 0x783d0 }))
      log(
        `${n} +${hex(o)}: ${[0, 4, 8, 12, 16, 20]
          .map((i) =>
            k
              .u32(k.code() + o + i)!
              .toString(16)
              .padStart(8, '0'),
          )
          .join(' ')}`,
      );
    log(`jugador: ${JSON.stringify({ ...k.own(), words: k.own().words.map(hex) })}`);
    log(`huecos ${JSON.stringify(k.slots())} · del jugador ${k.playerHeaps()}`);
    log(`libre: ${k.room()}`);
    const before = k.heaps();
    const steps: [string, () => Promise<number>][] = [
      ['rival 147', () => k.spawn(1, -2, 1, null)],
      ['red, piezas 0', () => k.spawn(2, -1, 1, LOOKS.red, 0)],
      ['chica 1, piezas 0', () => k.spawn(3, 1, 1, LOOKS.girl1, 0)],
      ['chica 3, piezas 0', () => k.spawn(4, 2, 1, LOOKS.girl3, 0)],
    ];
    let last = before;
    for (const [what, make] of steps) {
      const at = await make();
      const frames = await k.loaded();
      await game.run(30);
      const now = k.heaps();
      const changed = [...now].flatMap(([id, h]) => (last.get(id) && last.get(id)!.free !== h.free ? [`${id} ${h.free - last.get(id)!.free}`] : []));
      log(`${what}: ${hex(at)}, cargado en ${frames} · cambia ${changed.join(', ')}`);
      log(`   ${k.room()} · huecos ${k.slots().length} · del jugador ${k.playerHeaps()} · vivo ${await k.alive()}`);
      last = now;
    }
    game.shot('basics');
    log('ahora, chica con las piezas del jugador');
    const at = await k.spawn(5, 3, 1, variant(LOOKS.girl1, 2), 1);
    const frames = await k.loaded();
    await game.run(30);
    log(`${hex(at)}, cargado en ${frames} · ${k.room()} · del jugador ${k.playerHeaps()} · vivo ${await k.alive()}`);
    game.shot('basics-chica-jugador');
  },
};

/** `need_<montón>_<KB que se dejan libres>_<cross|save>`: ocupa lo demás con la función de reservar del juego, y prueba. */
async function need(game: Game3ds, k: Kit, heap: string, left: number, what: string) {
  const [a, b] = k.wrappers();
  const now = heap === '5a' ? k.plain() : k.model(0x5d);
  const got = await k.call(0x122920, [now.largest - left * 1024 - 16, heap === '5a' ? a : b]);
  log(`reservado ${hex(got)}: 5a ${k.plain().free}/${k.plain().largest} · 5d ${k.model(0x5d).free}`);
  if (what === 'save') await saveWith(game, k, 0);
  else await cross(game, k, []);
}

async function main() {
  mkdirSync(dir, { recursive: true });
  copyFileSync(sav, `${dir}/copia.main`);
  try {
    const game = await play(rom, readFileSync(`${dir}/copia.main`), dir);
    log('en el mapa');
    const k = await kit(game);
    const asked = /^need_(5a|5d)_(\d+)_(cross|save)$/.exec(name);
    if (asked) await need(game, k, asked[1], Number(asked[2]), asked[3]);
    else await scenarios[name](game, k);
  } catch (e) {
    log(`FALLO: ${(e as Error).stack}`);
    process.exitCode = 1;
  } finally {
    closeGame();
  }
}
void main();
