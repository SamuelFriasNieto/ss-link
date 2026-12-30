// Lo que lee `BATTLE` en Pokémon Esmeralda, en cada fotograma de varios combates seguidos: que en el campo estén los mismos,
// con los mismos PS, que en los datos con los que el juego calcula el combate, y que el entrenador se llame como dice el texto.
// Cada caso, en su proceso y a la vez, desde una partida de `cli.ts` y con una copia de la ROM si cambia a un entrenador.
import { type BattleSide, encodeText3, type PartyMon, BATTLE, PK3_PARTY_SIZE } from '@ss-link/family-pokemon';
import { partyMon } from '@ss-link/family-pokemon/testing';
import { isUnavailable } from '@ss-link/core';
import { spawn } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { emeraldBattle as AT, emeraldPlay, setEmeraldTeam, swapEmeraldTrainer } from '../engines';
import { describeBattle } from '../headless/report';
import { check, openGame } from './game';
import { Player } from './player';

/** El primer entrenador de la Ruta 102, y otros que se ponen en su lugar: uno con cuatro Pokémon y otro que lucha en doble, también con cuatro. */
const [YOUNGSTER, FOUR, DOUBLE] = [318, 616, 271];
/** Los que ven a la vez al jugador, por su número en el mapa, y dónde: a los dos lados de una casilla del camino. */
const TWO = { people: [3, 9], at: { x: 36, y: 14 } } as const;
/** Lo que el juego tarda, como mucho, en poner de acuerdo sus dos sitios al entrar y salir los Pokémon, en fotogramas. */
const LAG = 90;

/** Fotogramas de acuerdo tras los que ya se ve el combate, con todos en el campo. */
const SETTLED = 450;

const CASES = {
  entrenador: { swap: FOUR, foes: 4, sides: 1, onField: 1 },
  doble: { swap: DOUBLE, foes: 4, sides: 1, onField: 2 },
  dos: { swap: null, foes: 4, sides: 2, onField: 2 },
} as const;
type Case = keyof typeof CASES;

/** Con el primero debilitado, sale el segundo: su hueco no es el 0. Surf da a los dos rivales y no al compañero. Al 100 no ganan experiencia. */
const strong = (pid: number, species: number, hp = 400): PartyMon =>
  partyMon({
    pid,
    species,
    nickname: 'PRUEBA',
    level: 100,
    hp,
    maxHp: 400,
    stats: { hp: 400, atk: 999, def: 999, spa: 999, spd: 999, spe: 999 },
    moves: [{ id: 57, pp: 15 }],
  });
const TEAM = [strong(0x111, 258, 0), strong(0x222, 260), strong(0x333, 382)];

async function fight(name: Case, romPath: string, outDir: string): Promise<void> {
  const { swap, foes, sides, onField } = CASES[name];
  const game = await openGame(romPath, outDir);
  const { emu } = game;
  emu.writeSaveRam(new Uint8Array(readFileSync(join(outDir, 'entrenador.sav'))));
  const battle = game.capability(BATTLE);
  const view = (address: number, length: number) => {
    const raw = emu.read('main', { address, length })!.raw;
    return new DataView(raw.buffer, raw.byteOffset, length);
  };

  let now = battle.read();
  /** La primera lectura de este combate. */
  let first = now;
  /** Fotogramas seguidos sin cuadrar, los más que ha habido, y en cuántos ha cuadrado alguien en cada lado. */
  let [apart, worst, agreed] = [0, 0, 0];
  /** Los del rival que se han visto en el campo, por bando y hueco, y los textos. */
  const out = new Set<string>();
  const texts: Buffer[] = [];

  /** Los PID y los PS de los de ese lado, según los datos del combate y según el motor. */
  const theirs = (side: number) =>
    [side, side + 2]
      .filter((i) => i < view(AT.count, 1).getUint8(0))
      .map((i) => i * AT.battler.size)
      .map((at) => {
        const data = view(AT.battlers + at, AT.battler.size);
        return [data.getUint32(AT.battler.pid, true), data.getUint16(AT.battler.hp, true)];
      })
      .filter(([pid, hp]) => pid && hp)
      .map(String)
      .sort()
      .join(' ');
  const ours = (list: readonly BattleSide[]) =>
    list
      .flatMap((s) => s.active.map((i) => s.mons[i]))
      .map((m) => `${m.pid},${m.hp}`)
      .sort()
      .join(' ');

  const player = new Player(emu, () => {
    const next = battle.read();
    if (isUnavailable(now)) first = next;
    now = next;
    if (isUnavailable(now)) return void (apart = 0);
    const [mine, rival] = [ours(now.player ? [now.player] : []), ours(now.foes)];
    now.foes.forEach((s, i) => s.active.forEach((slot) => out.add(`${i}.${slot}`)));
    const same = mine === theirs(0) && rival === theirs(1);
    if (same && mine && rival) agreed++;
    apart = same ? 0 : apart + 1;
    if (apart > worst) worst = apart;
    const text = Buffer.from(emu.read('main', { address: AT.text.at, length: AT.text.size })!.raw);
    if (!texts.at(-1)?.equals(text)) texts.push(text);
  });
  const inBattle = () => !isUnavailable(now);

  /** En el menú del combate: cambia al tercero, y vuelve a abrir el equipo. Tu bando tiene que seguir en su orden, con el que lucha en el campo. */
  const swapInMenu = (what: string) => {
    const mine = () => (isUnavailable(now) ? '' : `${now.player?.mons.map((m) => m.pid).join()} [${now.player?.active.join()}]`);
    const order = TEAM.map((m) => m.pid).join();
    const inParty = () => Array.from({ length: TEAM.length }, (_, i) => view(emeraldPlay.party + i * PK3_PARTY_SIZE, 4).getUint32(0, true)).join();
    const open = (slot: number) => {
      // Si aún no toca elegir, las B pasan el texto. Que el juego lo reordene es lo que se quiere probar.
      player.until('el menú de equipo, que reordena el tuyo', () => inParty() !== order, ['B', 'B', 'DOWN', 'A'], 4_000);
      player.run(150);
      check(`${what}: con el menú abierto, tu bando es ${mine()}`, mine() === `${order} [${slot}]`);
    };
    open(1);
    game.shot(`menu-${name}`);
    player.tap('DOWN', 20);
    player.tap('DOWN', 20);
    player.tap('A', 40);
    player.tap('A', 40);
    player.until('el cambio', () => mine() === `${order} [2]`, [], 1_000);
    open(2);
    player.tap('B', 150);
    player.tap('UP', 20); // otra vez en Lucha
  };

  /** Hasta el final: A mientras haya alguien enfrente y, si no, B, para no cambiar cuando lo pregunte. */
  const finish = async (what: string, kind: string, count: number, many: number) => {
    check(`${what}: es de ${isUnavailable(now) ? now.reason : now.kind}`, !isUnavailable(now) && now.kind === kind);
    check(
      `${what}: alguien en el campo antes de salir (${describeBattle(first)})`,
      !isUnavailable(first) && ![...first.foes, first.player!].some((s) => s.active.length),
    );
    const start = player.frames;
    [worst, agreed] = [0, 0];
    out.clear();
    texts.length = 0;
    let shown = false;
    /** Contra el que lucha en individual, antes de atacar se cambia de Pokémon con el menú de equipo. */
    let swaps = name === 'entrenador' && kind === 'trainer';
    let trainers: (string | null)[] = [];
    while (inBattle()) {
      if (player.frames - start > 30_000) throw new Error(`${what}: no acaba`);
      if (isUnavailable(now)) break;
      trainers = now.foes.map((s) => s.trainer);
      const facing = now.foes.flatMap((s) => s.active).length;
      if (!shown && agreed > SETTLED && facing) {
        shown = true;
        game.shot(`combate-${name}-${kind}`);
        console.log(`${what}: ${describeBattle(now)}`);
        check(
          `${what}: ${now.foes.length} bandos con ${now.foes.map((s) => s.mons.length)} y ${facing} en el campo`,
          now.foes.length === (kind === 'wild' ? 1 : sides) && now.foes.flatMap((s) => s.mons).length === count && facing === many,
        );
        check(`${what}: tu bando no es el equipo`, now.player?.mons.map((m) => m.pid).join() === TEAM.map((m) => m.pid).join());
      }
      if (swaps && shown) {
        swapInMenu(what);
        swaps = false;
      }
      player.tap(facing && !swaps ? 'A' : 'B', 10);
      await new Promise((done) => setImmediate(done)); // que lo que se ha pedido a la ROM llegue
    }
    check(`${what}: el motor y el juego no dicen lo mismo durante ${worst} fotogramas`, worst <= LAG && shown);
    check(`${what}: han salido ${out.size} y eran ${count}`, out.size === count);
    for (const trainer of trainers)
      check(
        `${what}: el texto no nombra a ${trainer}`,
        kind === 'wild' ? trainer === null : !!trainer && texts.some((t) => t.includes(encodeText3(trainer).slice(0, -1))),
      );
    console.log(
      `${what}: bien${kind === 'wild' ? '' : ` (${trainers.join(' y ')})`}, ${player.frames - start} fotogramas; al salir y entrar, hasta ${worst} de diferencia`,
    );
    player.until('volver al mapa', () => player.onField, ['B'], 3_000);
    player.talk(12);
  };

  try {
    player.until('la partida', () => player.place.map !== 0 && view(emeraldPlay.header, 4).getUint32(0, true) !== 0, ['A', 'START'], 6_000);
    player.run(200);
    player.knowField();
    setEmeraldTeam(emu, TEAM);
    const block = view(emeraldPlay.block, 4).getUint32(0, true);
    const badge = block + AT.lastBadge.at;
    emu.write('main', badge, Uint8Array.of(view(badge, 1).getUint8(0) | AT.lastBadge.bit));
    if (swap === null) {
      // Al dar un paso, el juego pone a los personajes de alrededor donde diga la partida.
      TWO.people.forEach((id, i) => {
        const at = Array.from({ length: AT.people.count }, (_, n) => block + AT.people.at + n * AT.people.size).find((p) => view(p, 1).getUint8(0) === id)!;
        emu.write('main', at + AT.people.x, new Uint8Array(Int16Array.of(TWO.at.x, TWO.at.y + (i ? 1 : -1)).buffer));
        emu.write('main', at + AT.people.movement, Uint8Array.of(i ? AT.looking.UP : AT.looking.DOWN));
        emu.write('main', at + AT.people.sight, Uint8Array.of(1, 0));
      });
      player.until('que le vean los dos', inBattle, ['LEFT', 'A'], 6_000);
    } else {
      player.nextTo(player.people()[0]);
      player.until('el combate', inBattle, ['A'], 6_000);
    }
    await finish(`${name}, entrenador`, 'trainer', foes, onField);
    // Y en los siguientes, que empiezan con lo del anterior aún en la memoria.
    for (const which of ['un salvaje', 'otro salvaje']) {
      player.stroll(which, inBattle);
      await finish(`${name}, y después ${which}`, 'wild', 1, 1);
    }
  } catch (err) {
    game.shot(`parado-${name}`);
    throw new Error(`${(err as Error).message}. Mira parado-${name}.png`, { cause: err });
  }
}

/** Los tres casos, a la vez. `outDir` tiene ya `entrenador.sav`. */
export async function checkBattles(romPath: string, outDir: string): Promise<void> {
  const work = mkdtempSync(join(tmpdir(), 'ss-esmeralda-rom-'));
  try {
    const failed = await Promise.all(
      (Object.keys(CASES) as Case[]).map(async (name) => {
        const { swap } = CASES[name];
        const copy = join(work, `${name}.gba`);
        copyFileSync(romPath, copy);
        if (swap !== null) {
          const rom = new Uint8Array(readFileSync(copy));
          swapEmeraldTrainer(rom, YOUNGSTER, swap);
          writeFileSync(copy, rom);
        }
        const child = spawn(process.execPath, [...process.execArgv, __filename, copy, outDir, name], { stdio: ['ignore', 'pipe', 'pipe'] });
        const said: Buffer[] = [];
        for (const stream of [child.stdout, child.stderr]) stream.on('data', (d: Buffer) => said.push(d));
        const code = await new Promise((done) => child.on('close', done));
        process.stdout.write(Buffer.concat(said));
        return code === 0 ? [] : [name];
      }),
    );
    check(`los combates: ${failed.flat().join(', ')}`, !failed.flat().length);
  } finally {
    rmSync(work, { recursive: true, force: true, maxRetries: 5 });
  }
}

if (require.main === module) {
  const [romPath, outDir, name] = process.argv.slice(2);
  fight(name as Case, romPath, outDir).then(
    () => process.exit(0),
    (err: Error) => {
      console.error(err.message);
      process.exit(1);
    },
  );
}
