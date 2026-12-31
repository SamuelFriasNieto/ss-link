// La hora de la consola con el núcleo real (ADR 0026). Si una versión nueva del núcleo lee la hora de otra manera, falla
// aquí. Archivo aparte: un proceso, una ROM (ADR 0005).
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { MELONDS } from './core-profiles';
import { LibretroEmulator } from './emulator';
import { consoleClock, idleRom, secondsOfDay } from './test-rom';

const DLL = join(__dirname, '..', '..', '..', '..', 'cores', MELONDS.file);
const DAY = 24 * 3600;

describe.skipIf(!existsSync(DLL))('la hora de la consola con el núcleo real', () => {
  let dir = '';
  let emu: LibretroEmulator;
  const run = (frames: number) => {
    for (let i = 0; i < frames; i++) emu.runFrame();
  };
  const clock = () => consoleClock(emu.saveState()!);

  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'sslink-clock-'));
    emu = new LibretroEmulator(DLL, { system: dir, save: dir }, [{ name: 'main', base: 0x02000000, size: 0x400000 }]);
    emu.load(idleRom(), 'quieta.nds');
    run(1);
  });

  afterAll(() => {
    emu?.unload();
    rmSync(dir, { recursive: true, force: true });
  });

  /** Segundos entre la hora de la consola y la del PC, por el camino más corto (a medianoche no son 24 horas). */
  const behind = () => {
    const apart = Math.abs(clock().seconds - secondsOfDay(new Date()));
    return Math.min(apart, DAY - apart);
  };

  test('sin elegir hora, sigue a la del PC aunque el juego vaya acelerado', () => {
    // 5 segundos de juego: sin sincronizar, el reloj se adelantaría todo lo que el PC tarde de menos en emularlos. No más:
    // los servidores de la integración continua emulan unos 200 fotogramas por segundo, y cada test tiene 5 segundos.
    run(300);
    expect(behind()).toBeLessThanOrEqual(2);
  });

  test.each([8, 13, 18, 22])('se queda en la hora elegida: las %i', (hour) => {
    emu.setClockHour(hour);
    const before = new Date();
    run(2);
    const { date, hour: seen, minute } = clock();
    const after = new Date();
    expect(seen).toBe(hour);
    expect([before.getMinutes(), after.getMinutes()]).toContain(minute);
    expect([before.getDate(), after.getDate()]).toContain(date);
  });

  test('cargar un estado de otra hora no la cambia', () => {
    emu.setClockHour(8);
    run(2);
    const morning = emu.saveState()!;
    emu.setClockHour(22);
    expect(emu.loadState(morning)).toBe(true);
    run(2);
    expect(clock().hour).toBe(22);
  });

  test('al volver a seguir al PC, recupera su hora', () => {
    emu.setClockHour(22);
    run(2);
    emu.setClockHour(null);
    run(2);
    expect(behind()).toBeLessThanOrEqual(2);
  });
});
