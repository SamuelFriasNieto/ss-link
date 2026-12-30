// Comprueba Pokémon X e Y (motor de la 6.ª generación) con el juego real y una COPIA de una partida: arranca hasta el mapa y mira
// el equipo, la posición y los nombres y el sitio en el idioma de esa partida; saca de la ROM los iconos de todas las
// especies y formas, y busca los de tu equipo, píxel a píxel, en la pantalla de guardar; vuelve a un estado; escribe
// datos y código en el juego y vuelve atrás; mantiene un salto en la pieza del mapa mientras el juego la quita y la vuelve
// a poner; pide al juego funciones suyas, y memoria a la consola; y guarda desde el menú, apaga y sigue con lo guardado.
// Con otra copia, apuntada en una calle de Luminalia, repara la partida (ADR 0077), sigue dentro del edificio y sale a esa calle.
// Uso (desde la raíz): pnpm --filter @ss-link/tools n3ds -- <rom> <copia del archivo main> <carpeta-salida>
// La partida: en el mapa, y donde no haya nadie ni nada delante (se pulsa A de más).
// Las capturas llevan dibujos del juego: no las subas al repositorio.
import { isUnavailable, SAVE_REPAIR, type VideoFrame } from '@ss-link/core';
import {
  abilityName,
  GAME_TEXT,
  LEARNSETS,
  MAP_ITEMS,
  POKEDEX,
  lookOf,
  moveName,
  type NameKind,
  speciesName,
  SPRITES,
  WILD_ENCOUNTERS,
} from '@ss-link/family-pokemon';
import {
  ArmFinder,
  assemble,
  callTo,
  CodeHooks,
  controlMemory,
  fingerprint,
  type GameCall,
  GameCaller,
  type Hooks,
  loadedModules,
  moduleSegment,
  OwnMemory,
  programTails,
} from '@ss-link/system-3ds';
import { execFile } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { brokenStreet, savedOnStreet, trashLists } from '../engines';
import { describeItems } from '../headless/report';
import { findSprite } from '../sprites/compare';
import { closeGame, type Game3ds, play } from './play';

const from = process.env.INIT_CWD ?? process.cwd();
const [romPath, savPath, outDir] = process.argv
  .slice(2)
  .filter((a) => !a.startsWith('--'))
  .map((a) => resolve(from, a));
if (!outDir) {
  console.error('Uso: pnpm --filter @ss-link/tools n3ds -- <rom> <copia del archivo main> <carpeta-salida>');
  process.exit(1);
}
mkdirSync(outDir, { recursive: true });

/** Las especies de la 6.ª generación. */
const SPECIES = 721;
/** Los mapas con salvajes, en X y en Y: 53 con tabla, y dos que solo tienen cubos de basura. */
const WILD_MAPS = 55;
/** Más formas de las que tiene ninguna: de la que no existe sale el icono normal. */
const FORMS = 30;
/** «Guardar» en el menú: dónde se toca, en la pantalla de abajo. */
const SAVE = [60, 180] as const;
/** Dónde está tu equipo en la pantalla de guardar, en la imagen entera. Los iconos caben justos. */
const TEAM = { x: 40, y: 345, width: 320, height: 55 };
/**
 * Para comprobar que se escribe código: el salto del bucle principal que el juego da una vez por fotograma, a dónde va, y
 * dónde se ponen el código de prueba y su contador, en lo que sobra del programa (`programTails`).
 */
const LOOP = { site: 0x106730, to: 0x15f860, code: 0x53bf00, counter: 0x660f00 };
/** Una función del programa que suma dos números: es fácil saber lo que tiene que contestar. */
const SUM = { at: 0x12f76c, print: fingerprint('e0800001 e12fff1e') };
/** Dónde y cuánta memoria se le pide a la consola en la prueba. */
const OWN = { at: 0x0f000000, size: 0x100000 };
/**
 * El mapa: la lista de piezas del programa, el nombre de la suya y, en ella, una función que el juego llama varias veces
 * por segundo y el sitio desde donde la llama (el `bl`). Iguales en X y en Y.
 */
const FIELD = {
  modules: 0x5d0e88,
  name: 'DllField',
  called: fingerprint('e92d4ff8 e1a04000 e2800b0e e5d000eb e3500000 05940040 03700001'),
  caller: fingerprint('e1a00004 eb...... e28dd018 e1a00007 e8bd87f0'),
};
/** «Pokémon» en el menú: quita el mapa de la memoria. */
const TEAM_SCREEN = [60, 60] as const;
/** Con esto, solo arranca y mira que sigue en ese sitio. */
const SAME = '--sigue-en=';
/** Con esto, repara la partida y sale del edificio en el que la deja. */
const REPAIR = '--reparar';
/** Los iconos se mueven: se mira un rato, hasta ver cada uno quieto. */
const LOOKS = 40;

let failures = 0;
function check(ok: boolean, what: string): void {
  if (!ok) failures++;
  console.log(`${ok ? 'bien' : 'MAL '} ${what}`);
}

function part({ rgba, width }: VideoFrame, area: typeof TEAM) {
  const rows = Array.from({ length: area.height }, (_, y) =>
    rgba.subarray(((area.y + y) * width + area.x) * 4, ((area.y + y) * width + area.x + area.width) * 4),
  );
  const out = new Uint8ClampedArray(area.width * area.height * 4);
  rows.forEach((row, y) => out.set(row, y * area.width * 4));
  return { rgba: out, width: area.width, height: area.height };
}

const words = (...values: number[]) => new Uint8Array(Uint32Array.from(values).buffer);
/** Suma `step` al contador y sigue con lo que el juego iba a hacer, en `next`. */
const counting = (at: number, step: number, counter: number, next: number) =>
  assemble(`push {r0, r1}\nldr r0, =counter\nldr r1, [r0]\nadd r1, r1, #${step}\nstr r1, [r0]\npop {r0, r1}\nb next`, at, { counter, next }).bytes;
const inLoop = (step: number) => counting(LOOP.code, step, LOOP.counter, LOOP.to);

/** Escribe datos y código en el juego, mira que lo ejecuta y vuelve atrás. */
async function writing({ emu, run }: Game3ds): Promise<void> {
  const read = (address: number, length = 4) => emu.read('main', { address, length });
  const count = () => read(LOOP.counter)?.u32(LOOP.counter) ?? NaN;
  const [site, block, counter] = [read(LOOP.site), read(LOOP.code, inLoop(1).length), read(LOOP.counter)];
  const free = (view: typeof block) => !!view?.raw.every((b) => !b);
  const known = !!site && Buffer.compare(site.raw, callTo(LOOP.site, LOOP.to)) === 0 && free(block) && free(counter);
  check(known, 'el bucle del juego y el sitio de la prueba, como se esperaba');
  if (!known || !site) return;

  const zones = emu.zones().sort((a, b) => a.address - b.address);
  const last = zones.find((zone, i) => zones[i + 1] && zones[i + 1].address > zone.address + zone.length);
  check(!!last, 'hay un hueco en la memoria');
  if (!last) return;
  const edge = last.address + last.length - 4;
  const before = read(edge)!.raw;
  check(!emu.write('main', edge, new Uint8Array(8).fill(0xaa)) && Buffer.compare(read(edge)!.raw, before) === 0, 'lo que cruza un hueco no se escribe');

  const moment = emu.checkpoint();
  check(!!moment, 'guardar el momento');
  if (!moment) return;
  check(emu.write('main', LOOP.counter, words(1000)) && count() === 1000, 'escribir y leer lo escrito');
  const hook = { address: LOOP.site, bytes: callTo(LOOP.site, LOOP.code) };
  const put = emu.writeCode('main', [{ address: LOOP.code, bytes: inLoop(1) }, hook]);
  await run(60);
  check(put && count() === 1060, `el juego ejecuta código nuestro: ${count() - 1000} veces en 60 fotogramas`);
  const changed = emu.writeCode('main', [{ address: LOOP.code, bytes: inLoop(3) }]);
  await run(60);
  check(changed && count() === 1240, `y el nuevo, si se cambia: ${count() - 1060} en otros 60, de tres en tres`);
  const back = moment.back();
  const undone = Buffer.compare(read(LOOP.site)!.raw, site.raw) === 0 && free(read(LOOP.code, inLoop(1).length));
  await run(60);
  check(back && undone && count() === 0, 'volver atrás deja el juego como estaba, y sigue');
}

/** Un salto en la función del mapa de `FIELD`, que cuenta en los datos del bloque. Null si no está como se espera. */
function fieldHooks(finder: ArmFinder): Hooks | null {
  const called = finder.only(FIELD.called);
  const caller = called && finder.only(FIELD.caller, (at) => finder.callAt(at + 4) === called || finder.callAt(at + 4) === LOOP.code + FIELD_DATA.code);
  if (!called || !caller) return null;
  const code = counting(LOOP.code + FIELD_DATA.code, 1, LOOP.code + FIELD_DATA.at, called);
  const site = caller + 4;
  return {
    block: { address: LOOP.code, bytes: Uint8Array.from([...words(FIELD_DATA.mark, 0), ...code]) },
    sites: [{ address: site, game: callTo(site, called), ours: callTo(site, LOOP.code + FIELD_DATA.code) }],
  };
}
const FIELD_DATA = { mark: 0x4b4c5353, at: 4, size: 4, code: 8 };

/** Mantiene un salto en la pieza del mapa mientras el juego la quita y la vuelve a poner, y vuelve atrás. */
async function hooking({ emu, onFrame, press, run, touch }: Game3ds): Promise<void> {
  const moment = emu.checkpoint();
  if (!moment) return check(false, 'guardar el momento');
  const hooks = new CodeHooks(emu, 'main', FIELD_DATA);
  const count = () => emu.read('main', { address: LOOP.code + FIELD_DATA.at, length: 4 })?.u32(LOOP.code + FIELD_DATA.at) ?? NaN;
  const piece = () => loadedModules(emu, 'main', FIELD.modules).get(FIELD.name);
  let put = false;
  const stop = onFrame(() => {
    const at = piece();
    // Los datos que se dejan son los que hay: el contador lo lleva el código.
    put = hooks.keep(at === undefined ? null : moduleSegment(emu, 'main', at, 'code'), (code) => fieldHooks(new ArmFinder(code)), words(count()));
  });
  const more = async (what: string) => {
    const before = count();
    await run(60);
    check(put && count() > before, `${what}: ${count() - before} veces en 60 fotogramas`);
  };
  await run(1);
  await more('un salto en la pieza del mapa');
  const inside = emu.saveState();
  await press('X', 120);
  await touch(TEAM_SCREEN, 200);
  check(piece() === undefined && !put, 'en la pantalla del equipo, el juego quita esa pieza');
  for (let i = 0; i < 10 && piece() === undefined; i++) await press('B', 60);
  await run(120);
  await press('B', 120); // el menú, que para el mapa
  await more('de vuelta en el mapa, se repone');
  check(!!inside && emu.loadState(inside), 'volver a un estado con el salto dentro');
  await more('y sigue');
  stop();
  check(moment.back(), 'volver atrás lo quita');
  await run(60);
}

/** Pide al juego funciones suyas, memoria a la consola, y vuelve a estados con lo nuestro dentro y sin ello. */
async function calling({ emu, rom, run }: Game3ds): Promise<void> {
  const moment = emu.checkpoint();
  const tails = await programTails(rom);
  if (!moment || !tails) return check(false, 'guardar el momento y ver lo que sobra del programa');
  const from = 0x100000;
  const program = emu.read('main', { address: from, length: tails.code.from - from })!;
  const func = controlMemory(new ArmFinder(program));
  const known = func !== null && program.u32(SUM.at) === SUM.print[0].value && program.u32(SUM.at + 4) === SUM.print[1].value;
  check(known, 'las funciones que se van a llamar, como se esperaba');
  if (!known) return;
  const place = { site: LOOP.site, to: LOOP.to, block: tails.code.from };
  let caller = new GameCaller(emu, 'main', place);
  const own = () => new OwnMemory(emu, 'main', place, { ...OWN, func });
  let memory = own();
  const ask = async (call: GameCall) => {
    if (!caller.start(call)) return null;
    for (let i = 0; i < 30 && caller.running(); i++) await run(1);
    return caller.result();
  };
  const sum = (a: number, b: number) => ask({ func: SUM.at, args: [a, b] });
  const ready = async () => {
    for (let i = 0; i < 90 && !memory.ready(); i++) await run(1);
    return memory.ready();
  };
  const clean = emu.saveState();
  check((await sum(40, 2)) === 42, 'el juego ejecuta una función suya y contesta lo que debe');
  let right = 0;
  for (let i = 0; i < 100; i++) if ((await sum(i, 1000)) === i + 1000) right++;
  check(right === 100, `y ${right} de otras 100 seguidas`);
  check((await ask({ func: SUM.at, args: [1, 2], onlyIf: { address: SUM.at, value: 1 } })) === 0, 'si no se cumple la condición, no la llama');
  check(await ready(), `la consola da ${OWN.size / 1024} KB solo nuestros`);
  const code = OWN.at + 0x100;
  emu.writeCode('main', [
    {
      address: code,
      bytes: assemble('add r0, r0, r1\nadd r0, r0, r2\nadd r0, r0, r3\nldr r1, [sp]\nadd r0, r0, r1\nldr r1, [sp, #12]\nadd r0, r0, r1\nbx lr', code).bytes,
    },
  ]);
  const mine = () => ask({ func: code, args: [1, 10, 100, 1000, 10000, 0, 0, 100000] });
  check((await mine()) === 111111, 'el juego ejecuta código nuestro en ella, con ocho datos');
  const full = emu.saveState();
  check(!!clean && emu.loadState(clean) && !emu.read('main', { address: OWN.at, length: 4 }), 'volver a un estado de antes la quita');
  check((await sum(3, 4)) === 7 && (await ready()), 'y se puede volver a llamar y a pedirla');
  check(!!full && emu.loadState(full), 'volver a un estado con lo nuestro dentro');
  caller = new GameCaller(emu, 'main', place); // como con la app recién abierta
  memory = own();
  check(memory.ready() && (await mine()) === 111111 && (await sum(5, 6)) === 11, 'y sigue valiendo');
  check(moment.back(), 'volver atrás lo quita todo');
  await run(60);
}

const where = (p: { mapId: number; x: number; y: number } | null) => (p ? `mapa ${p.mapId} (${p.x},${p.y})` : 'fuera del mapa');

async function main(): Promise<void> {
  const game = await play(romPath, readFileSync(savPath), outDir);
  const start = game.position();
  const team = game.party();
  game.shot('mapa');
  check(team.length > 0, `equipo: ${team.map((m) => `${speciesName(m.species)} nv. ${m.level} ${m.hp}/${m.maxHp}`).join(', ')}`);

  const text = game.cap.get(GAME_TEXT);
  if (isUnavailable(text)) throw new Error(text.reason);
  for (const kind of ['move', 'ability', 'item'] satisfies NameKind[]) {
    const names = await text.names(kind);
    check(!!names && names.length > 100, `${kind}: ${names?.length ?? 0} nombres (${names?.slice(1, 4).join(', ')})`);
  }
  const [moves, abilities] = [await text.names('move'), await text.names('ability')];
  for (const m of team) {
    const own = m.moves.filter((move) => move.id > 0).map((move) => moves?.[move.id]);
    const ability = abilities?.[m.ability];
    check(
      own.length > 0 && own.every(Boolean) && !!ability,
      `${m.nickname}: ${own.join(', ')} · ${ability} (la app: ${m.moves
        .map((move) => moveName(move.id))
        .filter(Boolean)
        .join(', ')} · ${abilityName(m.ability)})`,
    );
  }
  const place = start && (await text.place?.(start.mapId));
  check(!!place, `sitio: ${where(start)} → «${place}»`);

  const wild = game.cap.get(WILD_ENCOUNTERS);
  if (isUnavailable(wild)) throw new Error(wild.reason);
  const areas = (await wild.all?.()) ?? [];
  const nameless = (await Promise.all(areas.map((a) => text.place?.(a.mapId)))).filter((name) => !name).length;
  check(areas.length === WILD_MAPS && !nameless, `salvajes en ${areas.length} mapas, ${nameless} sin nombre`);
  wild.here(); // se empiezan a leer
  await new Promise((r) => setTimeout(r, 500));
  const around = wild.here();
  const groups = isUnavailable(around) ? [] : around.groups;
  check(
    groups.length > 0 && isDeepStrictEqual(groups, areas.find((a) => a.mapId === start?.mapId)?.groups),
    `aquí: ${groups.map((g) => `${g.method}, ${g.mons.map((m) => `${speciesName(m.species)} ${m.chance} %`).join(', ')}`).join(' · ')}`,
  );

  const trash = game.emu.read('main', trashLists)?.bytes(trashLists.address, trashLists.length);
  const wrong = trash && trashLists.different(trash);
  check(wrong?.length === 0, `cubos de basura, como en la memoria del juego${wrong?.length ? `: no lo están las listas ${wrong.join(', ')}` : ''}`);

  const reader = game.cap.get(MAP_ITEMS);
  if (isUnavailable(reader)) throw new Error(reader.reason);
  reader.here(); // se empiezan a leer
  await new Promise((r) => setTimeout(r, 2000));
  const [items, itemNames] = [reader.here(), await text.names('item')];
  check(
    !isUnavailable(items),
    describeItems(items, (n) => itemNames?.[n]),
  );

  const dex = game.cap.get(POKEDEX);
  if (isUnavailable(dex)) throw new Error(dex.reason);
  const [caught, seen] = [dex.caught(), dex.seen()];
  if (isUnavailable(caught) || isUnavailable(seen)) throw new Error('No se puede leer la Pokédex');
  check(caught.size > 0 && [...caught].every((id) => seen.has(id)), `Pokédex: ${caught.size} capturados, ${seen.size} vistos`);
  const lists = game.cap.get(LEARNSETS);
  if (isUnavailable(lists)) throw new Error(lists.reason);
  const bad: number[] = [];
  for (let species = 1; species <= SPECIES; species++) {
    const list = await lists.of(species, 0);
    if (!list?.length || list.some((m) => !moves?.[m.id] || !m.description || !m.pp)) bad.push(species);
  }
  check(!bad.length, `movimientos por nivel de ${SPECIES} especies${bad.length ? ': faltan ' + bad.join(', ') : ''}`);

  const sprites = game.cap.get(SPRITES);
  if (isUnavailable(sprites)) throw new Error(sprites.reason);
  const looks = Array.from({ length: SPECIES * FORMS }, (_, i) => ({ species: Math.floor(i / FORMS) + 1, form: i % FORMS, egg: false }));
  const missing = (await Promise.all(looks.map((look) => sprites.icon(look)))).flatMap((icon, i) => (icon ? [] : [`${looks[i].species}-${looks[i].form}`]));
  check(
    !missing.length && !!(await sprites.icon({ species: 1, form: 0, egg: true })),
    `iconos de ${SPECIES} especies con sus formas, y el huevo${missing.length ? `: faltan ${missing.slice(0, 20).join(', ')}` : ''}`,
  );

  const state = game.emu.saveState();
  await game.run(120);
  check(!!state && game.emu.loadState(state), 'volver a un estado');
  await game.run(200);
  check(
    where(game.position()) === where(start) && game.party().length === team.length,
    `tras volver: ${where(game.position())}, ${game.party().length} en el equipo`,
  );
  await writing(game);
  await hooking(game);
  await calling(game);

  await game.press('X', 120);
  await game.touch(SAVE, 200);
  game.shot('guardar');
  const icons = await Promise.all(team.map((m) => sprites.icon(lookOf(m))));
  const best = team.map(() => Infinity);
  for (let n = 0; n < LOOKS && best.some((missed) => missed > 0); n++, await game.run(3)) {
    const now = game.image();
    if (now) icons.forEach((icon, i) => icon && best[i] && (best[i] = Math.min(best[i], findSprite(part(now, TEAM), icon).missed)));
  }
  team.forEach((m, i) => check(best[i] === 0, `icono de ${speciesName(m.species)}, como lo pinta el juego${best[i] ? `: le faltan ${best[i]} píxeles` : ''}`));

  for (let i = 0; i < 6; i++) await game.press('A', 100);
  game.shot('guardado');
  const after = game.emu.saveRam();
  const saved = !!after && Buffer.compare(after, readFileSync(savPath)) !== 0;
  check(saved, 'guardar desde el menú del juego');
  const repair = game.cap.get(SAVE_REPAIR); // al cerrar ya no está
  closeGame();
  if (!saved) return;

  const repaired = isUnavailable(repair) ? null : repair.repair(savedOnStreet(after));
  check(!!repaired, 'reparar una partida guardada en una calle de Luminalia');
  await Promise.all([again('guardada', after, `${SAME}${where(start)}`), ...(repaired ? [again('reparada', repaired, REPAIR)] : [])]);
}

/** Otro arranque, con esa partida. Cada uno necesita su proceso, como en la app. */
async function again(name: string, saved: Uint8Array, mode: string): Promise<void> {
  const path = join(outDir, `${name}.main`);
  writeFileSync(path, saved);
  const args = [...process.execArgv, __filename, romPath, path, outDir, mode];
  const { failed, stdout, stderr } = await new Promise<{ failed: boolean; stdout: string; stderr: string }>((done) =>
    execFile(process.execPath, args, { encoding: 'utf8' }, (err, stdout, stderr) => done({ failed: !!err, stdout, stderr })),
  );
  console.log(
    stdout
      .split(/\r?\n/)
      .filter((line) => /^(bien|MAL )/.test(line))
      .join('\n'),
  );
  if (failed) check(false, `seguir con la partida ${name}: ${stderr.trim()}`);
}

/** El arranque con la partida reparada: dentro del edificio, se puede andar y se sale a la calle. */
async function goOut(): Promise<void> {
  const game = await play(romPath, readFileSync(savPath), outDir);
  const inside = game.position();
  game.shot('reparada');
  check(
    inside?.mapId === brokenStreet.building && game.party().length > 0,
    `la reparada sigue dentro de un edificio: ${where(inside)}, con ${game
      .party()
      .map((m) => speciesName(m.species))
      .join(', ')}`,
  );
  for (let i = 0; i < 8 && game.position()?.mapId !== brokenStreet.map; i++) await game.press('DOWN', 60);
  await game.run(200);
  game.shot('calle');
  check(game.position()?.mapId === brokenStreet.map, `y se sale a la calle: ${where(game.position())}`);
  closeGame();
}

/** El arranque con lo que se acaba de guardar. */
async function goOn(expected: string): Promise<void> {
  const game = await play(romPath, readFileSync(savPath), outDir);
  game.shot('otra-vez');
  check(
    where(game.position()) === expected && game.party().length > 0,
    `con lo guardado sigue en ${where(game.position())}, con ${game
      .party()
      .map((m) => speciesName(m.species))
      .join(', ')}`,
  );
  closeGame();
}

const same = process.argv.find((a) => a.startsWith(SAME));
(same ? goOn(same.slice(SAME.length)) : process.argv.includes(REPAIR) ? goOut() : main())
  .then(() => {
    console.log(failures ? `${failures} no están bien` : 'todo bien');
    process.exit(failures ? 1 : 0);
  })
  .catch((err: Error) => {
    console.error(err);
    closeGame();
    process.exit(1);
  });
