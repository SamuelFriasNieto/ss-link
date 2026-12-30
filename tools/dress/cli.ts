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
  const state = () => `5d ${k.model(0x5d).free}/${k.model(0x5d).largest} · ${k.room()}`;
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
  `5d ${k.model(0x5d).free} · ${k.room()} · amigos ${k.friends().length}, dibujados ${k.friends().filter((c) => !c.bare).length} · huecos ${k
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

async function main() {
  mkdirSync(dir, { recursive: true });
  copyFileSync(sav, `${dir}/copia.main`);
  try {
    const game = await play(rom, readFileSync(`${dir}/copia.main`), dir);
    log('en el mapa');
    await scenarios[name](game, await kit(game));
  } catch (e) {
    log(`FALLO: ${(e as Error).stack}`);
    process.exitCode = 1;
  } finally {
    closeGame();
  }
}
void main();
