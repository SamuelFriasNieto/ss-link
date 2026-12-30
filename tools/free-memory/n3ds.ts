// Lo mismo que `cli.ts` para la 3DS: llena de marcas la memoria en la que va lo nuestro (lo que sobra del programa y la que
// se le pide a la consola, `OwnMemory`) y juega: menús, guardar, un combate salvaje y un cambio de mapa. Mira también que el
// juego no ponga nada suyo en las direcciones de esa memoria, y que nada nuestro acabe en la partida guardada.
// La partida, como en `tools/n3ds`: en el mapa, sin nadie delante y sobre la hierba.
import { ArmFinder, CALLER_SIZE, controlMemory, loadedModules, OwnMemory, programTails } from '@ss-link/system-3ds';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inputState } from '../headless/input';
import { closeGame, play } from '../n3ds/play';

/** El `bl` del bucle principal de X e Y al que se engancha `GameCaller`, a dónde va, y la lista de piezas del programa. */
const LOOP = { site: 0x106730, to: 0x15f860 };
const MODULES = 0x5d0e88;
const PROGRAM = 0x100000;
/** Mucha más de la que hará falta: si el juego sigue bien sin ella, es que a la consola le sobra. */
const OWN = { at: 0x0f000000, size: 0x400000 };
/** Entre la memoria del juego y su pila. Ahí solo puede estar lo nuestro. */
const BETWEEN = { from: 0x0e001000, to: 0x0ffc0000 };
const MARK = Buffer.from('ss-link!');
/** Las seis opciones del menú, en la pantalla de abajo. */
const MENU = [
  [60, 60],
  [240, 60],
  [60, 120],
  [240, 120],
  [60, 180],
  [240, 180],
] as const;
const SAVE_OPTION = 4;
/** «Huir», en el combate. */
const FLEE = [160, 215] as const;
const DIRECTIONS = ['UP', 'DOWN', 'LEFT', 'RIGHT'] as const;

const hex = (n: number) => `0x${n.toString(16)}`;

export async function freeMemory3ds(romPath: string, savPath: string, shots: string | null, check: (ok: boolean, what: string) => void): Promise<void> {
  const work = mkdtempSync(join(tmpdir(), 'sslink-libre-'));
  try {
    const saved = readFileSync(savPath);
    const { emu, onFrame, position, press, rom, run, shot: save, touch } = await play(romPath, saved, shots ?? work);
    const shot = (name: string) => void (shots && save(name));
    const tails = await programTails(rom);
    const program = tails && emu.read('main', { address: PROGRAM, length: tails.code.from - PROGRAM });
    const func = program && controlMemory(new ArmFinder(program));
    if (!tails || !func) return check(false, 'lo que sobra del programa y la función que reserva memoria');
    const own = new OwnMemory(emu, 'main', { ...LOOP, block: tails.code.from }, { ...OWN, func });
    for (let i = 0; i < 90 && !own.ready(); i++) await run(1);
    check(own.ready(), `la consola da ${OWN.size / 0x100000} MB`);
    if (!own.ready()) return;

    const areas = [{ from: tails.code.from + CALLER_SIZE, to: tails.code.to }, tails.data, { from: OWN.at + MARK.length, to: OWN.at + OWN.size }].map(
      ({ from, to }) => ({ address: Math.ceil(from / MARK.length) * MARK.length, end: Math.floor(to / MARK.length) * MARK.length }),
    );
    const marks = areas.map(({ address, end }) => ({ address, bytes: new Uint8Array(Buffer.alloc(end - address, MARK)) }));
    for (const { address, bytes } of marks) {
      check(!!emu.read('main', { address, length: bytes.length })?.raw.every((b) => b === 0), `a cero antes de usarla: ${hex(address)}, ${bytes.length} bytes`);
      emu.write('main', address, bytes);
    }

    const strangers = new Set<string>();
    let frames = 0;
    onFrame(() => {
      if (++frames % 10) return;
      for (const { address, length } of emu.zones()) {
        const inside = address < BETWEEN.to && address + length > BETWEEN.from;
        if (inside && (address < OWN.at || address + length > OWN.at + OWN.size)) strangers.add(`${hex(address)}+${hex(length)}`);
      }
    });
    const intact = (when: string) => {
      const broken = marks.filter(
        ({ address, bytes }) => Buffer.compare(emu.read('main', { address, length: bytes.length })?.raw ?? Buffer.alloc(0), bytes) !== 0,
      );
      check(!broken.length, `intacta ${when}${broken.map((m) => ` · cambia ${hex(m.address)}`).join('')}`);
      shot(when.replaceAll(' ', '-'));
    };
    const modules = () => loadedModules(emu, 'main', MODULES);
    const inField = () => modules().has('DllField');
    /** Vuelve al mapa, con las marcas puestas: cerrar pantallas a ciegas no siempre deja el menú igual. */
    const start = emu.saveState();
    const back = async () => {
      if (!start || !emu.loadState(start)) throw new Error('No se ha podido volver al mapa');
      await run(30);
    };

    let screens = 0;
    for (const [i, option] of MENU.entries()) {
      if (i === SAVE_OPTION) continue;
      await press('X', 100);
      await touch(option, 200);
      if (!inField()) screens++;
      intact(`en la opción ${i + 1} del menú`);
      await back();
    }
    check(screens >= 3, `se han abierto pantallas que quitan el mapa (${screens})`);

    await press('X', 100);
    await touch(MENU[SAVE_OPTION], 200);
    const hasSaved = () => Buffer.compare(emu.saveRam() ?? saved, saved) !== 0;
    for (let i = 0; i < 10 && !hasSaved(); i++) await press('A', 100);
    const after = emu.saveRam();
    check(hasSaved(), 'el juego ha guardado');
    check(
      !!after && [MARK, Buffer.from('SSCL'), Buffer.from('SSOM')].every((mark) => Buffer.from(after).indexOf(mark) < 0),
      'nada nuestro en la partida guardada',
    );
    intact('tras guardar');
    await back();

    const inBattle = () => modules().has('DllBattle');
    const flee = async () => {
      for (let i = 0; i < 40 && !inField(); i++) {
        await touch(FLEE, 60);
        await press('B', 40); // los mensajes
      }
    };
    for (let i = 0; i < 80 && !inBattle(); i++) {
      emu.setInput(inputState([i % 2 ? 'LEFT' : 'RIGHT']));
      await run(30);
    }
    emu.setInput(inputState([]));
    check(inBattle(), 'empieza un combate');
    await run(700);
    intact('en el combate');
    for (let i = 0; i < 8; i++) await press('A', 60); // un turno
    await flee();
    check(inField(), 'acaba el combate');
    await run(200);
    intact('tras el combate');

    // Desde el sitio de la partida: el combate lo deja en otro, y puede acabar en un centro Pokémon.
    await back();
    intact('al volver a un estado');
    const map = position()?.mapId;
    const same = () => position()?.mapId === map;
    for (const way of DIRECTIONS)
      // En esa dirección, hasta chocar. Un combate por el camino no cuenta.
      for (let steps = 0, stuck = 0; steps < 60 && stuck < 2 && same(); steps++) {
        const from = position();
        emu.setInput(inputState([way]));
        await run(40);
        emu.setInput(inputState([]));
        await run(5);
        if (inBattle() || !inField()) await flee();
        else stuck = position()?.x === from?.x && position()?.y === from?.y ? stuck + 1 : 0;
      }
    await run(200);
    check(position()?.mapId !== map, `cambia de mapa: de ${map} a ${position()?.mapId}`);
    intact('en otro mapa');
    check(
      !strangers.size,
      `el juego no pone nada suyo entre ${hex(BETWEEN.from)} y ${hex(BETWEEN.to)}${strangers.size ? `: ${[...strangers].slice(0, 5).join(', ')}` : ''}`,
    );
  } finally {
    closeGame();
    rmSync(work, { recursive: true, force: true, maxRetries: 5 });
  }
}
