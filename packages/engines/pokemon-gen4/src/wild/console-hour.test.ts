import { describe, expect, test } from 'vitest';
import { consoleHour } from './console-hour';

describe('consoleHour', () => {
  test('la del emulador, que puede ser la elegida en la app (ADR 0026)', () => {
    expect(consoleHour({ clockHour: () => 22 })()).toBe(22);
  });
  test('sin emulador, o si no la sabe, la del PC', () => {
    const pc = new Date().getHours();
    expect(consoleHour(undefined)()).toBe(pc);
    expect(consoleHour({})()).toBe(pc);
  });
});
