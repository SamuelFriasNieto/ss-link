// Comprueba con Pokémon Esmeralda los estados de guardado (ADR 0025) y la hora (ADR 0026) de la GBA, con el motor de la app,
// el núcleo y el disco de verdad. Un estado vuelve con su partida: si no, tras cargarlo y guardar, el juego podría abrir otra.
// Uso (desde la raíz): pnpm --filter @ss-link/tools gba-states -- <rom> <carpeta-salida> [estados|hora]
// Sin decir cuál, las dos, una detrás de otra. Empieza una partida nueva: no usa ninguna tuya.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { DAY_TIMES } from '../../apps/desktop/src/engine/protocol';
import { answer, type Emerald, inOwnProcess, LOOP, openEmerald, PLACE, saveName } from './game';

/** Dentro de `gSaveBlock2Ptr`: cuánto se aparta el reloj del cartucho de la hora que puso el jugador, y hasta cuándo se han contado las bayas. */
const OFFSET = '[0x03005D90]+0x98:5';
const COUNTED = '[0x03005D90]+0xA0:5';
/** La hora del juego la última vez que la miró. Las tres, igual: días (dos bytes), hora, minuto y segundo. */
const GAME_TIME = '0x03005CF8:5';
/** El juego mira la hora en el mapa cada dos minutos largos. */
const UNTIL_IT_LOOKS = 9000;
/** Más de lo que tarda el motor en volver a mirar si hay que guardar en el disco. */
const SIX_SECONDS = 360;

const from = process.env.INIT_CWD ?? process.cwd();
const [romArg, outArg, what, dataArg, loopArg] = process.argv.slice(2).filter((a) => a !== '--');
if (!outArg) {
  console.error('Uso: pnpm --filter @ss-link/tools gba-states -- <rom> <carpeta-salida> [estados|hora]');
  process.exit(1);
}
const [romPath, outDir] = [resolve(from, romArg), resolve(from, outArg)];

let failed = false;
const check = (ok: boolean, what: string) => {
  console.log(`${ok ? 'OK   ' : 'FALLO'} ${what}`);
  failed ||= !ok;
};
const same = (a: Uint8Array, b: Uint8Array) => Buffer.compare(a, b) === 0;

/** Sube a la habitación y pone en hora el reloj de la pared, que es cuando el juego empieza a contar el tiempo. */
async function setBedroomClock(game: Emerald): Promise<void> {
  await game.until('mem:[0x03005D8C]+4:2=0101', ['UP'], 3000, 1);
  await game.run(120);
  for (const key of ['DOWN', 'LEFT', 'LEFT', 'UP', 'UP']) {
    await game.run(16, [key]);
    await game.run(30);
  }
  const none = game.bytes(OFFSET);
  for (let i = 0; game.bytes(OFFSET) === none; i++) {
    if (i === 60) throw new Error('no ha puesto el reloj en hora');
    await game.press(i % 2 ? 'UP' : 'A', 90); // arriba, para decir que sí
  }
  const at = game.bytes(PLACE);
  for (let i = 0; game.bytes(PLACE) === at; i++) {
    if (i === 60) throw new Error('la madre no acaba de hablar');
    await game.press('B', 90);
    await game.run(24, ['DOWN']);
    await game.run(30);
  }
}

/** Lo que el juego haya guardado llega al disco: escribirlo tarda un momento de verdad. */
async function toDisk(game: Emerald): Promise<void> {
  await game.run(SIX_SECONDS);
  await new Promise((r) => setTimeout(r, 500));
}

async function states(game: Emerald, data: string): Promise<void> {
  const { host, emulator, posted } = game;
  const sav = join(data, 'saves', `${saveName(romPath)}.sav`);
  const ram = () =>
    [
      [0x0200_0000, 0x4_0000],
      [0x0300_0000, 0x8000],
    ].map(([address, length]) => emulator.read('main', { address, length })!.raw);
  const sameRam = (a: Uint8Array[], b: Uint8Array[]) => a.every((zone, i) => same(zone, b[i]));
  const order = async (m: { action: 'save' | 'load'; slot: number } | { action: 'undo' }) => {
    await host.handle({ t: 'state', ...m });
    const done = posted.filter((p) => p.t === 'state-done').at(-1)!;
    return { ok: done.ok, text: done.text };
  };
  const expectOk = async (what: string, m: Parameters<typeof order>[0]) => {
    const { ok, text } = await order(m);
    check(ok, `${what}: ${text}`);
  };

  await game.newGame();
  await game.save('estado');
  const [oldRam, oldSave] = [ram(), emulator.saveRam()!];
  await expectOk('guardar un estado', { action: 'save', slot: 1 });

  await setBedroomClock(game);
  await game.save('despues', true);
  await toDisk(game);
  const [newRam, newSave] = [ram(), emulator.saveRam()!];
  check(same(readFileSync(sav), newSave) && !same(oldSave, newSave), 'lo guardado después del estado está en el disco');

  await expectOk('cargar el estado', { action: 'load', slot: 1 });
  check(sameRam(ram(), oldRam), 'la memoria vuelve a la del estado');
  check(same(emulator.saveRam()!, oldSave), 'la partida del cartucho, también');
  await toDisk(game);
  check(same(readFileSync(sav), newSave), 'cargar no cambia la partida del disco');
  await expectOk('deshacer la carga', { action: 'undo' });
  check(sameRam(ram(), newRam) && same(emulator.saveRam()!, newSave), 'deshacer devuelve la memoria y la partida');

  const file = join(data, 'states', saveName(romPath), '1.state');
  const whole = readFileSync(file);
  writeFileSync(file, Buffer.from(whole).fill(0, whole.length >> 1)); // como tras un corte de luz
  const damaged = await order({ action: 'load', slot: 1 });
  check(!damaged.ok, `un estado dañado no se carga: ${damaged.text}`);
  check(sameRam(ram(), newRam) && same(emulator.saveRam()!, newSave), 'y el juego sigue como estaba');
  writeFileSync(file, whole);

  await expectOk('cargarlo otra vez', { action: 'load', slot: 1 });
  await game.run(60);
  await game.save('otra-linea', true);
}

async function hours(game: Emerald): Promise<void> {
  const { host, bytes, run } = game;
  await game.newGame();
  await setBedroomClock(game);
  const seconds = (time: string) => {
    const [low, high, hour, minute, second] = time.split(' ').map((b) => parseInt(b, 16));
    return ((((low | (high << 8)) << 16) >> 16) * 24 + hour) * 3600 + minute * 60 + second;
  };
  const offset = bytes(OFFSET)!;
  let counted = seconds(bytes(COUNTED)!);
  for (const time of ['morning', 'night', null] as const) {
    await host.handle({ t: 'clock', time });
    const before = new Date().getHours(); // la del PC puede cambiar mientras tanto
    await run(UNTIL_IT_LOOKS);
    const now = seconds(bytes(GAME_TIME)!);
    const wanted = time ? [DAY_TIMES[time]] : [before, new Date().getHours()];
    const hour = Math.floor((now + seconds(offset)) / 3600) % 24;
    check(wanted.includes(hour), `${time ?? 'la hora del PC'}: el reloj del cartucho dice las ${hour}`);
    const later = seconds(bytes(COUNTED)!);
    check(
      later >= counted && bytes(OFFSET) === offset,
      `   la partida no va hacia atrás (contado hasta las ${(later / 3600).toFixed(1)} h; el juego, a las ${(now / 3600).toFixed(1)} h)`,
    );
    counted = later;
  }
}

async function play(data: string): Promise<void> {
  const game = await openEmerald(romPath, data, outDir);
  try {
    if (what === 'estados') await states(game, data);
    else if (what === 'hora') await hours(game);
    else await game.resume(loopArg);
    game.shoot(what);
    answer([game.bytes(PLACE), game.bytes(LOOP)]);
  } catch (err) {
    game.shoot(`parado-${what}`);
    throw new Error(`${what}: ${(err as Error).message}. Mira parado-${what}.png`, { cause: err });
  }
  await game.host.stop();
}

type Seen = [place: string, mapLoop: string];

async function main(): Promise<void> {
  mkdirSync(outDir, { recursive: true });
  if (dataArg) return play(dataArg);
  const data = mkdtempSync(join(tmpdir(), 'sslink-gba-states-'));
  try {
    if (what !== 'estados') inOwnProcess<Seen>(__filename, romPath, outDir, 'hora', join(data, 'hora'));
    if (what === 'hora') return;
    const [left, mapLoop] = inOwnProcess<Seen>(__filename, romPath, outDir, 'estados', data);
    const [back] = inOwnProcess<Seen>(__filename, romPath, outDir, 'final', data, mapLoop);
    check(back === left, `al abrir otra vez, se sigue en lo guardado tras cargar el estado (${left}; ahora, ${back})`);
  } finally {
    rmSync(data, { recursive: true, force: true, maxRetries: 5 });
  }
}

main()
  .catch((err) => {
    console.error(err);
    failed = true;
  })
  .finally(() => process.exit(failed ? 1 : 0));
