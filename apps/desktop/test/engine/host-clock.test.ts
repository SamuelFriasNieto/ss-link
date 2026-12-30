import { expect, test } from 'vitest';
import { WINDOW_ORDERS, type DayTime } from '../../src/engine/protocol';
import { PATH, setup } from './fakes';

const clock = (time: DayTime | null) => ({ t: 'clock' as const, time });

async function loaded() {
  const s = setup();
  await s.host.handle({ t: 'load', romPath: PATH });
  return s;
}

test('la ventana puede dar la orden', () => {
  expect(WINDOW_ORDERS.has('clock')).toBe(true);
});

test.each([
  ['morning', 8],
  ['day', 13],
  ['evening', 18],
  ['night', 22],
] as const)('«%s» deja la consola en las %i', async (time, hour) => {
  const { host, emulator } = await loaded();
  await host.handle(clock(time));
  expect(emulator.fixedHour).toBe(hour);
});

test('sin franja, la consola vuelve a seguir al PC', async () => {
  const { host, emulator } = await loaded();
  await host.handle(clock('night'));
  await host.handle(clock(null));
  expect(emulator.fixedHour).toBeNull();
});

test.each([['noon'], ['toString'], [22], [undefined], [{}]])('una franja que no existe (%s) no cambia nada', async (time) => {
  const { host, emulator } = await loaded();
  await host.handle(clock('day'));
  await host.handle(clock(time as DayTime));
  expect(emulator.fixedHour).toBe(13);
});
