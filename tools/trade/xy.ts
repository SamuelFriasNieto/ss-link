// Los intercambios (`TRADE`, ADR 0082) en Pokémon X e Y con el juego real y una COPIA de una partida, con el motor como lo usa la
// app: para el mapa, cambia el primero del equipo por uno que llega «de otro jugador», ve la escena y abre otra vez la partida
// guardada. En DS, `cli.ts`.
// Uso (desde la raíz): pnpm --filter @ss-link/tools trade-xy -- <rom> <copia del archivo main> <carpeta-salida> [--casos=evoluciona,piedra,…]
// Casos: evoluciona (Graveler), piedra (con Piedra Eterna, no), objeto (Onix con Revestimiento Metálico, que se gasta), huevo,
// seguidos (dos, el segundo sin evolución), cierre (la app se cierra en mitad de la escena), cancelar y mutuo (Shelmet por
// Karrablast, que solo evolucionan cambiándose entre sí). Cada uno, en su proceso, de tres en tres.
// La partida: en el mapa, a pie y fuera de las calles de Luminalia. Las capturas llevan dibujos del juego: no las subas al repositorio.
import { isUnavailable, STATE_LOCK } from '@ss-link/core';
import { editPartyPk6, fromWire, toWire, TRADE, type TradeState, type WirePokemon } from '@ss-link/family-pokemon';
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { editTeamXY, fillTeamXY } from '../engines';
import { closeGame, type Game3ds, play } from '../n3ds/play';

const CASES = ['evoluciona', 'piedra', 'objeto', 'huevo', 'seguidos', 'cierre', 'cancelar', 'mutuo'];
const AT_ONCE = 3;
const from = process.env.INIT_CWD ?? process.cwd();
const option = (name: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const cases = option('casos')?.split(',') ?? CASES;
/** Lo que tiene que haber al abrir otra vez: la especie del primero y el PID de los demás. */
const reopened = option('abierta');
const [romPath, savPath, outDir] = process.argv
  .slice(2)
  .filter((a) => !a.startsWith('--'))
  .map((a) => resolve(from, a));
if (!outDir || cases.some((c) => !CASES.includes(c))) {
  console.error(`Uso: pnpm --filter @ss-link/tools trade-xy -- <rom> <copia del archivo main> <carpeta-salida> [--casos=${CASES.join(',')}]`);
  process.exit(1);
}
mkdirSync(outDir, { recursive: true });

const [GRAVELER, GOLEM, ONIX, STEELIX, TOGEPI, KARRABLAST, SHELMET, ACCELGOR] = [75, 76, 95, 208, 175, 588, 616, 617];
const [EVERSTONE, METAL_COAT, TACKLE] = [229, 233, 33];
/** Lo que gana uno del nivel 30, según cómo crece su especie: al evolucionar, el juego lo calcula todo con ella. */
const EXP: Partial<Record<number, number>> = { [GRAVELER]: 21760, [ONIX]: 27000, [SHELMET]: 27000, [KARRABLAST]: 27000, [TOGEPI]: 0 };
const PARTNER = { name: 'Eco', id: 12345, female: true };
/** Dónde va cada cosa en un PK6. */
const AT = { pid: 0x18, species: 8, item: 0x0a, owner: 0x0c, exp: 0x10, form: 0x1d, nickname: 0x40, moves: 0x5a, pp: 0x62, ivs: 0x74, handler: 0x78 };
const MORE = { trainer: 0xb0, handled: 0x93, friendship: 0xa2, level: 0xec, hp: 0xf0 };
const [EGG, NICKNAMED] = [1 << 30, 0x8000_0000];
const FRIENDSHIP = 70;

let failed = 0;
let name = '';
const check = (ok: boolean, what: string) => {
  console.log(`${ok ? 'bien' : 'MAL '}  ${name}: ${what}`);
  if (!ok) failed++;
};
const write = (data: DataView, at: number, text: string) => {
  for (let i = 0; i < 13; i++) data.setUint16(at + i * 2, text.charCodeAt(i) || 0, true);
};
const read = (data: DataView, at: number) => {
  const units = Array.from({ length: 13 }, (_, i) => data.getUint16(at + i * 2, true));
  return String.fromCharCode(...units.slice(0, units.indexOf(0)));
};

/** El que manda el otro jugador, hecho a partir de uno de esta partida: así está entero. */
function giftOf(mine: WirePokemon, species: number, { item = 0, egg = false, pid = 0x1234_5678 } = {}): WirePokemon {
  const raw = editPartyPk6(fromWire(mine), (data) => {
    data.setUint32(AT.pid, pid, true);
    data.setUint16(AT.species, species, true);
    data.setUint16(AT.item, item, true);
    data.setUint32(AT.owner, PARTNER.id, true);
    data.setUint32(AT.exp, EXP[species] ?? 0, true);
    data.setUint8(AT.form, 0);
    write(data, AT.nickname, 'AMIGO');
    write(data, MORE.trainer, PARTNER.name);
    for (let i = 0; i < 4; i++) {
      data.setUint16(AT.moves + i * 2, i ? 0 : TACKLE, true);
      data.setUint8(AT.pp + i, i ? 0 : 35);
    }
    const ivs = data.getUint32(AT.ivs, true) & ~EGG;
    data.setUint32(AT.ivs, (ivs | NICKNAMED | (egg ? EGG : 0)) >>> 0, true); // sin mote, al evolucionar cambia de nombre
    data.setUint8(MORE.level, egg ? 1 : 30);
  });
  if (!raw) throw new Error('No se puede leer el primero del equipo');
  return toWire(raw, 'pk6');
}

async function open(path: string) {
  const game = await play(romPath, readFileSync(path), outDir);
  const [trade, lock] = [game.cap.get(TRADE), game.cap.get(STATE_LOCK)];
  if (isUnavailable(trade)) throw new Error(trade.reason);
  if (isUnavailable(lock)) throw new Error(lock.reason);
  for (let i = 0; i < 100 && (trade.status().busy !== null || !trade.party()); i++) {
    await new Promise((done) => setTimeout(done, 5));
    await game.run(4);
  }
  return { ...game, trade, lock };
}
type Game = Awaited<ReturnType<typeof open>>;

const where = (game: Game3ds) => JSON.stringify(game.position());
async function moves(game: Game3ds): Promise<boolean> {
  const start = where(game);
  for (const key of ['LEFT', 'RIGHT', 'UP', 'DOWN']) {
    await game.press(key, 20, 24);
    if (where(game) !== start) return true;
  }
  return false;
}
/** Como el panel: lo pide hasta que se puede, y espera a que el juego esté parado. */
async function hold(game: Game, received: WirePokemon): Promise<boolean> {
  for (let i = 0; i < 120; i++) {
    const [mine] = game.trade.party() ?? [];
    if (mine && game.trade.prepare(0, mine.wire, received, PARTNER)) break;
    await game.run(1);
  }
  for (let i = 0; i < 60 && game.trade.state() === 'holding'; i++) await game.run(1);
  return game.trade.state() === 'held';
}
/** Hasta que acabe, pulsando A de vez en cuando: la evolución lo pide. `until`: dejarlo ahí. */
async function finish(game: Game, label: string, until: () => boolean = () => false): Promise<TradeState> {
  for (let i = 0; i < 200 && game.trade.state() === 'trading' && !until(); i++) {
    if (i % 2) await game.press('A', 54);
    else await game.run(60);
    if (i % 6 === 0) game.shot(`${label}${String(i * 60).padStart(5, '0')}`);
  }
  return game.trade.state();
}

async function runCase(): Promise<void> {
  const game = await open(savPath);
  const mutual = name === 'mutuo';
  // Por si la partida solo tiene uno: el último que puede luchar no se cambia.
  if (!fillTeamXY(game.emu, Math.max(3, game.party().length))) throw new Error('No hay equipo');
  if (mutual) editTeamXY(game.emu, (mon, slot) => slot === 0 && mon.become(KARRABLAST, 0));
  const before = game.party();
  const mine = game.trade.party()![0].wire;
  const wanted = {
    piedra: { gift: giftOf(mine, GRAVELER, { item: EVERSTONE }), species: GRAVELER, item: EVERSTONE },
    objeto: { gift: giftOf(mine, ONIX, { item: METAL_COAT }), species: STEELIX, item: 0 },
    mutuo: { gift: giftOf(mine, SHELMET), species: ACCELGOR, item: 0 },
    huevo: { gift: giftOf(mine, TOGEPI, { egg: true }), species: TOGEPI, item: 0 },
  }[name] ?? { gift: giftOf(mine, GRAVELER), species: GOLEM, item: 0 };

  const saved = game.emu.saveRam()!.slice();
  const changed = () => game.emu.saveRam()!.some((b, i) => b !== saved[i]);
  check(game.trade.status().busy === null, `se puede intercambiar ${game.trade.status().busy ?? ''}`);
  check(await hold(game, wanted.gift), 'el juego se para');
  if (game.trade.state() !== 'held') return; // lo demás no diría nada
  check(game.lock.locked, 'no deja cargar estados');
  const still = where(game);
  const asking = game.onFrame(() => void game.trade.state());
  await game.press('LEFT', 30, 30);
  check(where(game) === still && !changed() && game.party()[0]?.pid === before[0].pid, 'parado no cambia nada');

  if (name === 'cancelar') {
    game.trade.cancel();
    await game.run(30);
    check(game.trade.state() === 'idle' && !game.lock.locked && !changed(), 'se suelta sin tocar la partida');
    check(await moves(game), 'el jugador se mueve');
    asking();
    check(await hold(game, wanted.gift), 'se puede volver a parar');
    await game.run(700); // la app ya no pregunta
    check(await moves(game), 'sin la app, el juego se suelta solo');
    return;
  }
  check(game.trade.go(), 'acepta la orden');
  if (name === 'cierre') {
    await finish(game, `${name}-`, changed);
    await game.run(400);
    check(game.trade.state() === 'trading' && changed(), 'la partida ya está guardada durante la escena');
    wanted.species = GRAVELER;
  } else {
    const end = await finish(game, `${name}-`);
    check(end === 'done', `acaba guardado (${end})`);
    await game.run(60);
    if (name === 'seguidos') {
      check(await hold(game, giftOf(mine, ONIX, { pid: 0x2345_6789 })), 'el juego se para otra vez');
      check(game.trade.go() && (await finish(game, `${name}-b-`)) === 'done', 'el segundo también acaba');
      await game.run(60);
      wanted.species = ONIX;
    }
    const [mon] = game.party();
    check(mon?.species === wanted.species && mon.nickname === 'AMIGO' && mon.item === wanted.item, `queda ${mon?.species} «${mon?.nickname}» con ${mon?.item}`);
    if (name === 'huevo') check(mon.egg, 'sigue siendo un huevo');
    else
      editPartyPk6(fromWire(game.trade.party()![0].wire), (data) => {
        const [handler, friendship] = [read(data, AT.handler), data.getUint8(MORE.friendship)];
        check(
          handler === game.trade.status().trainer?.name && data.getUint8(MORE.handled) === 1 && friendship === FRIENDSHIP,
          `es tuyo, con amistad ${friendship}`,
        );
        check(read(data, MORE.trainer) === PARTNER.name, 'y de quien lo crio');
      });
    check(!game.lock.locked && (await moves(game)), 'el jugador se mueve');
  }
  game.shot(`${name}-final`);
  const path = join(outDir, `${name}.main`);
  writeFileSync(path, game.emu.saveRam()!);
  closeGame();
  const want = [wanted.species, ...before.slice(1).map((m) => m.pid)].join(',');
  console.log(`${name}: se abre otra vez (${want})`);
  if (await child(romPath, path, outDir, `--casos=${name}`, `--abierta=${want}`)) failed++;
}

async function runReopened(want: string): Promise<void> {
  const game = await open(savPath);
  const [species, ...rest] = want.split(',').map(Number);
  const [first, ...others] = game.party();
  check(first?.species === species && first.nickname === 'AMIGO', `al volver a abrir, ${game.party().map((m) => m.species)}`);
  check(others.map((m) => m.pid).join() === rest.join(), 'el resto del equipo sigue igual');
  check(await moves(game), 'y se puede jugar');
  game.shot(`${name}-reabierta`);
}

const child = (...args: string[]): Promise<number> =>
  new Promise((done) => spawn(process.execPath, [...process.execArgv, __filename, ...args], { stdio: 'inherit' }).on('close', (code) => done(code ?? 1)));

async function main(): Promise<void> {
  if (cases.length === 1) {
    [name] = cases;
    return reopened ? runReopened(reopened) : runCase();
  }
  const pending = [...cases];
  const worker = async () => {
    for (let next = pending.shift(); next; next = pending.shift()) if (await child(romPath, savPath, outDir, `--casos=${next}`)) failed++;
  };
  await Promise.all(Array.from({ length: AT_ONCE }, worker));
}

main()
  .catch((err: Error) => {
    console.error(err);
    failed++;
  })
  .finally(() => {
    closeGame();
    process.exit(failed ? 1 : 0);
  });
