// El texto instantáneo de Pokémon Esmeralda (ADR 0068), contra lo que hace el juego: desde el mismo instante, con la opción
// puesta y sin ella, los textos tienen que acabar en la misma letra y esperar lo mismo, y con ella, sin escribirse poco a poco.
// Cada caso, en su proceso y a la vez, desde una partida de `cli.ts`.
import { BATTLE, INSTANT_TEXT } from '@ss-link/family-pokemon';
import { isUnavailable } from '@ss-link/core';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { emeraldPlay, emeraldText as AT } from '../engines';
import { check, openGame } from './game';
import { Player } from './player';

const CASES = ['mapa', 'combate'] as const;
type Case = (typeof CASES)[number];
/** Lo que se mira tras cada texto, y lo que un texto puede llevar sin acabar con la opción puesta: el fotograma en el que el juego lo pide. */
const WATCHED = 400;
const AT_MOST = 6;
const HALFWAY = 30;

async function compare(name: Case, romPath: string, outDir: string): Promise<void> {
  const game = await openGame(romPath, outDir);
  const { emu } = game;
  emu.writeSaveRam(new Uint8Array(readFileSync(join(outDir, 'hierba.sav'))));
  const [text, battle] = [game.capability(INSTANT_TEXT), game.capability(BATTLE)];
  let on = false;
  /** Fotogramas con un texto a medio escribir. */
  let writing = 0;
  const printers = () => {
    const raw = emu.read('main', { address: AT.printers, length: AT.count * AT.size })!.raw;
    const view = new DataView(raw.buffer, raw.byteOffset, raw.length);
    return Array.from({ length: AT.count }, (_, i) => i * AT.size).map((at) => ({
      letter: view.getUint32(at, true),
      active: view.getUint8(at + AT.active) === 1,
      state: view.getUint8(at + AT.state),
    }));
  };
  const player = new Player(emu, () => {
    check('el motor no puede con el texto', text.apply(on) === true);
    if (printers().some((p) => p.active && p.state === 0)) writing++;
  });
  const inBattle = () => !isUnavailable(battle.read());

  player.until(
    'la partida',
    () => player.place.map !== 0 && !!emu.read('main', { address: emeraldPlay.header, length: 4 })!.raw.some(Boolean),
    ['A', 'START'],
    6_000,
  );
  player.run(200);
  player.knowField();
  if (name === 'combate') player.stroll('un salvaje', inBattle);
  else {
    const { x, y } = player.place;
    const far = (t: { x: number; y: number }) => Math.abs(t.x - x) + Math.abs(t.y - y);
    player.nextTo(player.signs().sort((a, b) => far(a) - far(b))[0]);
  }

  const from = emu.saveState()!;
  const before = printers().map((p) => p.letter);
  const run = (wanted: boolean, shot: string) => {
    emu.loadState(from);
    on = wanted;
    writing = 0;
    if (name === 'mapa') player.tap('A', 0);
    // La captura, con el texto recién empezado: es donde se nota.
    player.until('un texto', () => writing > 0, [], WATCHED);
    player.run(HALFWAY);
    game.shot(`texto-${name}-${shot}`);
    player.run(WATCHED);
    // Hasta qué letra ha llegado cada texto nuevo, y si ha acabado o espera al botón.
    const stops = printers().flatMap((p, i) => (p.letter === before[i] ? [] : [`${i}: ${p.letter.toString(16)}${p.active ? `, en ${p.state}` : ''}`]));
    return { writing, stops: stops.join(' | ') };
  };
  // El estado se carga con lo contrario puesto: así se ve también que se pone y se quita.
  const instant = run(true, 'instantaneo');
  const usual = run(false, 'de-siempre');
  const again = run(true, 'otra-vez');
  console.log(`${name}: a medio escribir, ${usual.writing} fotogramas sin la opción y ${instant.writing} con ella; paradas: ${usual.stops} y ${instant.stops}`);
  check(`${name}: sin la opción, el texto no se escribe poco a poco`, usual.writing > AT_MOST * 4);
  check(`${name}: con ella tarda ${instant.writing} fotogramas`, instant.writing <= AT_MOST);
  check(`${name}: se paran en sitios distintos`, usual.stops !== '' && instant.stops === usual.stops);
  check(`${name}: al volver a encenderla no hace lo mismo`, again.writing === instant.writing && again.stops === instant.stops);
}

/** Los casos, a la vez. `outDir` tiene ya `hierba.sav`. */
export async function checkText(romPath: string, outDir: string): Promise<void> {
  const failed = await Promise.all(
    CASES.map(async (name) => {
      const child = spawn(process.execPath, [...process.execArgv, __filename, romPath, outDir, name], { stdio: ['ignore', 'pipe', 'pipe'] });
      const said: Buffer[] = [];
      for (const stream of [child.stdout, child.stderr]) stream.on('data', (d: Buffer) => said.push(d));
      const code = await new Promise((done) => child.on('close', done));
      process.stdout.write(Buffer.concat(said));
      return code === 0 ? [] : [name];
    }),
  );
  check(`el texto instantáneo: ${failed.flat().join(', ')}`, !failed.flat().length);
}

if (require.main === module) {
  const [romPath, outDir, name] = process.argv.slice(2);
  (name ? compare(name as Case, romPath, outDir) : checkText(romPath, outDir)).then(
    () => process.exit(0),
    (err: Error) => {
      console.error(err.message);
      process.exit(1);
    },
  );
}
