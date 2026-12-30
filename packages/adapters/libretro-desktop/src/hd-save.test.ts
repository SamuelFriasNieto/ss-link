// La partida que se escribe tras cargar llega al cartucho, también a más resolución (ADR 0070). El núcleo la pasa en su
// primer fotograma: darlo antes de tiempo deja al jugador con una partida nueva. En su propio archivo: un proceso, una ROM.
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { MELONDS } from './core-profiles';
import { LibretroEmulator } from './emulator';
import { idleRom } from './test-rom';

const DLL = join(__dirname, '..', '..', '..', '..', 'cores', MELONDS.file);

test.skipIf(!existsSync(DLL))(
  'la partida escrita al cargar es la que ve el juego, y no se pierde lo escrito después en la RAM',
  (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'sslink-hd-'));
    const emu = new LibretroEmulator(DLL, { system: dir, save: dir }, [{ name: 'main', base: 0x02000000, size: 0x400000 }], { resolution: 2 });
    try {
      const rom = idleRom();
      rom.set(Buffer.from('IPKE'), 0x0c); // por el código, el núcleo sabe qué memoria de guardado lleva el cartucho…
      const view = new DataView(rom.buffer);
      view.setUint32(0x20, 0x4000, true); //  …pero si el programa empieza antes, la toma por casera y no le pone ninguna
      view.setUint32(0x24, 0x02000800, true); // donde empieza a ejecutar
      view.setUint32(0x2c, 0x1000, true);
      view.setUint32(0x4000, 0xe7ffdeff, true); // zona segura ya descifrada
      view.setUint32(0x4004, 0xe7ffdeff, true);
      view.setUint32(0x4800, 0xeafffffe, true); // b .
      view.setUint16(0x15c, 0xcf56, true); // la suma del logotipo, que se exige a los juegos de verdad
      emu.load(rom, 'con-partida.nds');
      t.skip(emu.resolution !== 2, 'este equipo no tiene el OpenGL que hace falta');
      const mark = Buffer.from('ESTA ES LA PARTIDA DEL JUGADOR');
      const save = emu.saveRam()!.slice();
      save.set(mark, 0x100);
      expect(emu.writeSaveRam(save)).toBe(true);
      emu.write('main', 0x02100000, Uint8Array.of(1, 2, 3, 4));
      emu.runFrame();
      expect(Buffer.from(emu.saveRam()!).equals(save), 'arrancar no cambia la partida: la app no tiene nada que escribir').toBe(true);
      expect(Buffer.from(emu.saveState()!).includes(mark), 'la partida está en el cartucho').toBe(true);
      expect(Array.from(emu.read('main', { address: 0x02100000, length: 4 })!.raw)).toEqual([1, 2, 3, 4]);
    } finally {
      emu.unload();
      rmSync(dir, { recursive: true, force: true });
    }
  },
  60_000,
); // compila sus shaders
