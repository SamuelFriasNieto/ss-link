import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { everyTick } from '../../src/engine/host';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

test('llama cada 4 ms', () => {
  let calls = 0;
  const stop = everyTick(() => (calls++, false));
  vi.advanceTimersByTime(40);
  expect(calls).toBe(10);
  stop();
  vi.advanceTimersByTime(40);
  expect(calls).toBe(10);
});

test('si queda trabajo, vuelve enseguida en vez de esperar al siguiente turno', async () => {
  vi.useRealTimers();
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] }); // setImmediate, de verdad
  let calls = 0;
  const stop = everyTick(() => ++calls < 5);
  vi.advanceTimersByTime(4);
  for (let i = 0; i < 10; i++) await new Promise((r) => setImmediate(r));
  expect(calls).toBe(5);
  stop();
});

test('al parar, también se cancela la vuelta pendiente', () => {
  let calls = 0;
  const stop = everyTick(() => (calls++, true));
  vi.advanceTimersToNextTimer();
  expect(calls).toBe(1);
  stop();
  vi.advanceTimersByTime(100);
  expect(calls).toBe(1);
});
