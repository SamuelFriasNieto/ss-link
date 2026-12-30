// Las ayudas de Pokémon Esmeralda que cambian la partida o los salvajes, con el juego de verdad y desde la `hierba.sav` de
// `cli.ts`. `curar` (ADR 0063): un equipo herido, envenenado y sin PP queda curado, y sigue así al guardar y reabrir.
// `repelente` (ADR 0065): quién sale andando por la hierba en cada modo, y con un estado guardado con él puesto.
// `cueva` y `agua`: lo mismo con todos, en los otros sitios donde salen al andar.
import { isUnavailable } from '@ss-link/core';
import { BATTLE, encodePartyPk3, PARTY, PARTY_CARE, type PartyMon, REPEL, type RepelMode } from '@ss-link/family-pokemon';
import { partyMon } from '@ss-link/family-pokemon/testing';
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { emeraldPlay, setEmeraldTeam } from '../engines';
import { check, ready } from './game';
import { openSave } from './travel';

const CASES = ['curar', 'repelente', 'cueva', 'agua'] as const;
type Case = (typeof CASES)[number] | 'sano';
const ROUTE_102 = 0x0011;
/** Dónde salen salvajes sin hierba. En la Ruta 119, en mitad del río. */
const PLACES = { cueva: { map: 0x1807 }, agua: { map: 0x0022, at: { x: 18, y: 18 } } };
const HEALED = 'curada.sav';
/** En los datos de un Pokémon del equipo. Con el PID y el entrenador a cero no van cifrados. */
const MON = { size: 100, checksum: 0x1c, ppUps: 0x28, status: 0x50 };
const [POISON, SLEEP] = [0x08, 0x03];
/** Arañazo y Ascuas, con sus PP: a uno se le dan tres Más PP. */
const [SCRATCH, EMBER] = [
  { id: 10, pp: 35 },
  { id: 52, pp: 25 },
];
const WITH_UPS = 56;
/** Fotogramas andando. Sin repelente sale alguien mucho antes. */
const WALK = 6_000;
/** Los de la Ruta 102 van del 3 al 4. */
const LEVELS = { low: 1, middle: 4, high: 60 };

const one = (level: number, change: Partial<PartyMon> = {}) =>
  partyMon({ pid: 0x222, species: 255, nickname: 'PRUEBA', level, hp: 90, maxHp: 90, ability: 66, moves: [SCRATCH, EMBER], ...change });

async function heal(romPath: string, outDir: string): Promise<void> {
  const { game, player, write, arrive } = await openSave(romPath, outDir, 'hierba.sav');
  const [care, party] = [game.capability(PARTY_CARE), game.capability(PARTY)];
  arrive(ROUTE_102);
  player.knowField();
  const empty = [SCRATCH, EMBER].map((m) => ({ ...m, pp: 0 }));
  setEmeraldTeam(game.emu, [one(20, { pid: 0, hp: 3, moves: empty }), one(20, { hp: 0, moves: empty }), one(20, { pid: 0x333, moves: [SCRATCH] })]);
  const first = encodePartyPk3(one(20, { pid: 0, hp: 3, moves: empty }));
  first[MON.ppUps] = 3;
  first[MON.checksum] += 3;
  first[MON.status] = POISON;
  write(emeraldPlay.party, first);
  write(emeraldPlay.party + 2 * MON.size + MON.status, Uint8Array.of(SLEEP));
  // Los PP base se leen de la ROM, y aquí el juego avanza sin soltar el hilo.
  care.blocked();
  await new Promise((done) => setTimeout(done, 200));
  const told = () =>
    ready(party.read())
      .mons.map((m) => `${m.hp}/${m.maxHp} PS y ${m.moves.map((move) => move.pp).join('+')} PP`)
      .join(', ');
  const before = told();
  check(`herido no se puede curar: ${care.blocked()}`, care.blocked() === null);
  /** El menú de equipo, que es la segunda opción. */
  const showTeam = (name: string) => {
    player.until('su opción', () => player.menu === 1, ['UP'], 1_000);
    player.tap('A', 120);
    game.shot(name);
  };
  player.tap('START', 30);
  check(`con el menú abierto se cura: ${care.blocked()}`, care.heal() === 'not-on-field');
  showTeam('curar-1-antes');
  check('no se ha abierto el equipo', !player.onField);
  check(`en otra pantalla se cura: ${care.blocked()}`, care.heal() === 'not-on-field');
  player.until('volver', () => player.onField, ['B'], 1_200);
  player.run(60);
  player.talk(3);
  check(`no se pide la cura: ${care.blocked()}`, care.heal() === 'started');
  player.run(2);
  const { mons } = ready(party.read());
  const pp = mons.map((m) => m.moves.map((move) => move.pp).join('+')).join(' ');
  check(
    `no ha curado: ${told()}, ${care.blocked()}`,
    !care.healing() && care.blocked() === 'healthy' && mons.every((m) => m.hp === m.maxHp) && pp === `${WITH_UPS}+25 35+25 35`,
  );
  writeFileSync(join(outDir, HEALED), player.save());
  player.tap('START', 30);
  showTeam('curar-2-despues');
  check('al guardar y reabrir ya no está curado', await child('sano', romPath, outDir));
  console.log(`curar: ${before} → ${told()}`);
}

/** La partida que se acaba de guardar. */
async function healthy(romPath: string, outDir: string): Promise<void> {
  const { game, player, arrive } = await openSave(romPath, outDir, HEALED);
  const care = game.capability(PARTY_CARE);
  arrive(ROUTE_102);
  care.blocked();
  await new Promise((done) => setTimeout(done, 200));
  player.run(2);
  const team = ready(game.capability(PARTY).read()).mons;
  check(`equipo ${care.blocked()}`, care.blocked() === 'healthy' && team.length === 3 && team[0].moves[0].pp === WITH_UPS);
}

async function repel(name: 'repelente' | 'cueva' | 'agua', romPath: string, outDir: string): Promise<void> {
  let mode: RepelMode = 'off';
  let apply: () => void = () => {};
  const { game, player, arrive, go } = await openSave(romPath, outDir, 'hierba.sav', () => apply());
  const { emu } = game;
  const [cap, battle, care] = [game.capability(REPEL), game.capability(BATTLE), game.capability(PARTY_CARE)];
  apply = () => check('el motor no admite el repelente', cap.apply(mode) === true);
  arrive(ROUTE_102);
  player.knowField();
  const wild = () => {
    const now = battle.read();
    return isUnavailable(now) ? null : (now.foes[0]?.mons[0] ?? null);
  };
  let [there, back] = ['LEFT', 'RIGHT'];
  if (name === 'repelente') player.toGrass();
  else {
    const to = PLACES[name];
    go(to.map, 'at' in to ? to.at : undefined);
    player.unseen();
    const start = emu.saveState()!;
    const way = [
      ['UP', 'DOWN'],
      ['DOWN', 'UP'],
      ['LEFT', 'RIGHT'],
      ['RIGHT', 'LEFT'],
    ].find(([forth]) => {
      emu.loadState(start);
      const from = player.place;
      player.run(60, forth);
      const now = player.place;
      return player.onField && now.map === to.map && Math.abs(now.x - from.x) + Math.abs(now.y - from.y) >= 2;
    });
    if (!way) throw new Error('No hay por dónde andar');
    [back, there] = way;
    player.run(20);
  }
  const base = emu.saveState()!;
  /** El nivel del primero que sale, o null si no sale nadie. `turn`: con otra suerte. */
  const walk = (wanted: RepelMode, level: number, turn = 0, from = base): number | null => {
    emu.loadState(from);
    mode = wanted;
    setEmeraldTeam(emu, [one(level)]);
    player.run(1 + turn * 7);
    const end = player.frames + WALK;
    let steps = 0;
    while (!wild() && player.frames < end) {
      if (name === 'repelente') player.wander(steps++);
      else player.run(12, steps++ % 2 ? back : there);
    }
    return wild()?.level ?? null;
  };
  const turns = [0, 1, 2, 3, 4];

  const without = turns.slice(0, 3).map((turn) => walk('off', LEVELS.high, turn));
  check(
    `apagado no sale nadie: ${without}`,
    without.every((level) => level !== null),
  );
  check(`en un combate se cura: ${care.blocked()}`, care.blocked() === 'battle');
  game.shot(`repelente-${name}`);
  const all = turns.slice(0, 3).map((turn) => walk('all', LEVELS.low, turn));
  check(
    `con todos sale alguien: ${all}`,
    all.every((level) => level === null),
  );
  const saved = emu.saveState()!;
  check('un estado guardado con él puesto deja el mapa sin salvajes', walk('off', LEVELS.high, 0, saved) !== null);
  if (name === 'repelente') {
    check('con débiles sale uno de menos nivel', walk('weak', LEVELS.high) === null);
    const same = turns.map((turn) => walk('weak', LEVELS.middle, turn));
    check(
      `con débiles y el primero al ${LEVELS.middle}: ${same}`,
      same.some((level) => level !== null) && same.every((level) => level === null || level >= LEVELS.middle),
    );
    const lower = turns.map((turn) => walk('weak', LEVELS.low, turn));
    check(`con débiles y el primero al ${LEVELS.low}: ${lower}`, lower.every((level) => level !== null) && lower.some((level) => level! < LEVELS.middle));
  }
  console.log(`${name}: apagado, salen del ${without.join(', ')}; con todos, nadie en ${3 * WALK} fotogramas`);
}

async function run(name: Case, romPath: string, outDir: string): Promise<void> {
  if (name === 'curar') await heal(romPath, outDir);
  else if (name === 'sano') await healthy(romPath, outDir);
  else await repel(name, romPath, outDir);
}

/** En otro proceso: cada uno solo puede abrir el juego una vez. */
async function child(name: Case, romPath: string, outDir: string): Promise<boolean> {
  const proc = spawn(process.execPath, [...process.execArgv, __filename, romPath, outDir, name], { stdio: 'inherit' });
  return (await new Promise((done) => proc.on('close', done))) === 0;
}

/** `outDir` tiene ya `hierba.sav`. */
export async function checkCare(romPath: string, outDir: string, names: readonly Case[] = CASES): Promise<void> {
  const good = await Promise.all(names.map((name) => child(name, romPath, outDir)));
  check(`las ayudas: ${names.filter((_, i) => !good[i]).join(', ')}`, good.every(Boolean));
}

if (require.main === module) {
  const [romPath, outDir, name] = process.argv.slice(2);
  (name ? run(name as Case, romPath, outDir) : checkCare(romPath, outDir)).then(
    () => process.exit(0),
    (err: Error) => {
      console.error(`${name ?? ''}: ${err.message}`);
      process.exit(1);
    },
  );
}
