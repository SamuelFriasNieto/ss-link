// El reparto de la experiencia (ADR 0044) y el tope de nivel (ADR 0056) en Pokémon Esmeralda, con el juego de verdad y desde
// la `entrenador.sav` de `cli.ts`: con Repartir Experiencia y sin él, con un huevo y un debilitado en el equipo, contra un
// salvaje y contra un entrenador, con un estado guardado hecho con las opciones y tras guardar y reabrir. Lo que tiene que
// ganar cada uno se calcula aquí, con lo que da cada especie según la ROM.
// Uso, suelto: pnpm --filter @ss-link/tools exec tsx emerald/exp.ts <rom> <carpeta con entrenador.sav> [reparto|tope]
import { isUnavailable } from '@ss-link/core';
import { BATTLE, editPk3, encodePartyPk3, EXP_SHARE, internalSpecies3, LEVEL_CAP, type PartyMon, PK3, PK3_PARTY_SIZE } from '@ss-link/family-pokemon';
import { partyMon } from '@ss-link/family-pokemon/testing';
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { emeraldBattle, emeraldPlay, emeraldTables } from '../engines';
import { check } from './game';
import { openSave } from './travel';

const CASES = ['reparto', 'tope'] as const;
type Case = (typeof CASES)[number] | 'quedan';
const ROUTE_102 = 0x0011;
const SAVED = 'tope.sav';
const [SURF, EXP_SHARE_ITEM, ZIGZAGOON] = [57, 182, 263];
/** Zigzagoon sube con el cubo del nivel. */
const at = (level: number) => level ** 3;
const SIZE = 6;
/** El tope de estas pruebas es el del primer líder, el 15: a los del equipo les falta esto para llegar. */
const [CAP, SHORT] = [15, 5];

const one = (level: number, exp: number, change: Partial<PartyMon> = {}) =>
  editPk3(
    encodePartyPk3(
      partyMon({ pid: 0x222, species: ZIGZAGOON, nickname: 'PRUEBA', level, hp: 300, maxHp: 300, ability: 53, moves: [{ id: 33, pp: 35 }], ...change }),
    ),
    (mon) => mon.setUint32(PK3.exp, exp, true),
  )!;
const strong = { stats: { hp: 300, atk: 900, def: 900, spa: 900, spd: 900, spe: 900 }, moves: [{ id: SURF, pp: 15 }] };

async function play(name: Case, romPath: string, outDir: string): Promise<void> {
  let options: [percent: number, offset: number | null] = [0, null];
  let apply: () => void = () => {};
  const { game, player, view, write, inSave, arrive } = await openSave(romPath, outDir, name === 'quedan' ? SAVED : 'entrenador.sav', () => apply());
  const { emu } = game;
  const [share, cap, battle] = [game.capability(EXP_SHARE), game.capability(LEVEL_CAP), game.capability(BATTLE)];
  apply = () => check('las opciones se admiten', share.share(options[0]) === true && !isUnavailable(cap.apply(options[1])));
  arrive(ROUTE_102);
  player.knowField();

  const team = () =>
    Array.from({ length: SIZE }, (_, i) => {
      const raw = emu.read('main', { address: emeraldPlay.party + i * PK3_PARTY_SIZE, length: PK3_PARTY_SIZE })!.raw;
      let [exp, evs] = [0, 0];
      editPk3(raw, (mon) => {
        exp = mon.getUint32(PK3.exp, true);
        for (let k = 0; k < 6; k++) evs += mon.getUint8(PK3.evs + k);
      });
      return { exp, evs, level: raw[PK3.level] };
    });
  if (name === 'quedan') {
    const now = team().map((m) => `${m.level}/${m.exp}`);
    return check(
      `al reabrir, ${now.join(' ')}`,
      now.slice(0, 3).every((m) => m === `${CAP}/${at(CAP)}`),
    );
  }
  const fill = (mons: readonly Uint8Array[]) => {
    mons.forEach((mon, i) => write(emeraldPlay.party + i * PK3_PARTY_SIZE, mon));
    write(emeraldPlay.partyCount, Uint8Array.of(mons.length));
  };
  inSave(emeraldBattle.lastBadge.at, Uint8Array.of(0)); // sin medallas
  const start = emu.saveState()!;
  /** Lo que da una especie, de la ROM. */
  const worth = async (species: number, level: number) => {
    const table = new DataView((await game.rom.read(emeraldTables.species, 4)).slice().buffer).getUint32(0, true) - 0x0800_0000;
    const [gives] = await game.rom.read(table + internalSpecies3(species)! * emeraldTables.speciesRow + emeraldTables.yield, 1);
    return Math.floor((gives * level) / 7);
  };

  interface Fight {
    title: string;
    percent?: number;
    offset?: number | null;
    trainer?: true;
    /** Cambia a estas opciones cuando ya se combate, al volver a un estado hecho con las otras. */
    then?: [number, number | null];
    shot?: string;
  }
  const fight = ({ title, percent = 0, offset = null, trainer, then, shot }: Fight) => {
    options = [percent, offset];
    if (trainer) {
      player.nextTo(player.people()[0]);
      player.until('el combate', () => !isUnavailable(battle.read()), ['A'], 6_000);
    } else player.stroll('un salvaje', () => !isUnavailable(battle.read()));
    const foes = new Map<number, [species: number, level: number]>();
    const end = player.frames + 30_000;
    let [turn, loaded] = [0, false];
    for (;;) {
      const now = battle.read();
      if (isUnavailable(now)) break;
      for (const m of now.foes.flatMap((s) => s.active.map((i) => s.mons[i]))) foes.set(m.pid, [m.species, m.level]);
      if (then && foes.size && !loaded) {
        const state = emu.saveState()!;
        options = then;
        emu.loadState(state);
        loaded = true;
      }
      if (player.frames > end) throw new Error(`${title}: no acaba`);
      player.tap(turn++ % 5 === 4 ? 'B' : 'A', 10);
      if (shot && turn % 12 === 0) game.shot(`${shot}-${String(turn).padStart(3, '0')}`);
    }
    player.until('volver al mapa', () => player.onField, ['B'], 3_000);
    player.talk(6);
    return [...foes.values()];
  };

  if (name === 'reparto') {
    const mons = (holder = 0) => [
      one(20, at(20), strong),
      one(20, at(20)),
      one(20, at(20), { item: holder }),
      one(20, at(20), { egg: true }),
      one(20, at(20), { hp: 0 }),
      one(20, at(20)),
    ];
    const cases: (Fight & { item?: true; part: number })[] = [
      { title: 'apagado, solo quien lucha', part: 0 },
      { title: 'apagado, con Repartir Experiencia: a medias, como en el juego', item: true, part: 0 },
      { title: 'al 50 %', percent: 50, part: 50, shot: 'reparto' },
      { title: 'al 50 %, con Repartir Experiencia: no se suman', percent: 50, item: true, part: 50 },
      { title: 'al 100 %, contra un entrenador', percent: 100, trainer: true, part: 100 },
      { title: 'apagado, con un estado guardado al 100 % y con tope', percent: 100, offset: -10, then: [0, null], part: 0 },
    ];
    for (const c of cases) {
      emu.loadState(start);
      fill(mons(c.item ? EXP_SHARE_ITEM : 0));
      const before = team();
      const foes = fight(c);
      const wanted = [0, 0, 0, 0, 0, 0];
      for (const [species, level] of foes) {
        const total = await worth(species, level);
        const half = c.item && !c.percent ? Math.floor(total / 2) : total;
        // Los de prueba son de otro entrenador: también ganan la mitad más por eso.
        const boost = (n: number) => Math.floor((n * 150) / 100);
        const more = (n: number) => boost(c.trainer ? boost(n) : n);
        wanted[0] += more(half);
        if (c.item && !c.percent) wanted[2] += more(half);
        if (c.part) for (const i of [1, 2, 5]) wanted[i] += more(Math.max(1, (total * Math.round((c.part * 1024) / 100)) >> 10));
      }
      const gains = team().map((m, i) => m.exp - before[i].exp);
      check(`${c.title}: ganan ${gains.join(', ')}, y tenían que ser ${wanted.join(', ')}`, gains.join() === wanted.join() && wanted[0] > 0);
      console.log(`${c.title}: bien (${gains.join(', ')})`);
    }
    return;
  }

  const close = at(CAP) - SHORT;
  fill([one(CAP - 1, close, strong), one(CAP - 1, close), one(CAP - 1, close), one(CAP, at(CAP)), one(30, at(30)), one(CAP - 1, close, { hp: 0 })]);
  const before = team();
  fight({ title: 'hasta el tope', percent: 100, offset: 0, trainer: true, shot: 'tope' });
  const capped = team();
  check(
    `se quedan en ${capped.map((m) => `${m.level}/${m.exp}`).join(' ')}`,
    capped.slice(0, 3).every((m) => m.level === CAP && m.exp === at(CAP) && m.evs > 0) &&
      capped.slice(3).every((m, i) => m.exp === before[i + 3].exp && m.evs === 0),
  );
  write(emeraldPlay.party, one(CAP, at(CAP), strong)); // al subir, el juego le ha devuelto sus características
  const reached = JSON.stringify(
    team()
      .slice(0, 3)
      .map((m) => m.exp),
  );
  const evs = team()
    .map((m) => m.evs)
    .join();
  fight({ title: 'en el tope', percent: 100, offset: 0 });
  check(
    'en el tope siguen ganando',
    JSON.stringify(
      team()
        .slice(0, 3)
        .map((m) => m.exp),
    ) === reached &&
      team()
        .map((m) => m.evs)
        .join() === evs,
  );
  writeFileSync(join(outDir, SAVED), player.save());
  check('tras guardar y reabrir', await child('quedan', romPath, outDir));
  console.log(`tope: del ${CAP - 1} al ${CAP}, ni un punto más; ya en él, nada, tampoco esfuerzo; y así queda guardado`);
  void view;
}

/** En otro proceso: cada uno solo puede abrir el juego una vez. */
async function child(name: Case, romPath: string, outDir: string): Promise<boolean> {
  const proc = spawn(process.execPath, [...process.execArgv, __filename, romPath, outDir, name], { stdio: 'inherit' });
  return (await new Promise((done) => proc.on('close', done))) === 0;
}

/** `outDir` tiene ya `entrenador.sav`. */
export async function checkExp(romPath: string, outDir: string): Promise<void> {
  const good = await Promise.all(CASES.map((name) => child(name, romPath, outDir)));
  check(`la experiencia: ${CASES.filter((_, i) => !good[i]).join(', ')}`, good.every(Boolean));
}

if (require.main === module) {
  const [romPath, outDir, name] = process.argv.slice(2);
  (name ? play(name as Case, romPath, outDir) : checkExp(romPath, outDir)).then(
    () => process.exit(0),
    (err: Error) => {
      console.error(`${name ?? ''}: ${err.message}`);
      process.exit(1);
    },
  );
}
