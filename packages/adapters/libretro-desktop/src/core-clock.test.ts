// La cuenta del reloj (ADR 0026), sin el núcleo: con él se comprueba en clock-hour.test.ts.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { AzaharClock, CoreClock, type ZoneOfTheCore } from './core-clock';

/** La zona horaria que lee el núcleo, de mentira: null es la del PC. */
class FakeZone implements ZoneOfTheCore {
  west: number | null = null;
  writes = 0;
  set(secondsWest: number) {
    this.west = secondsWest;
    this.writes++;
  }
  restore() {
    this.west = null;
  }
}

/** La hora local que ve el núcleo con esa zona. */
const seen = (utc: string, west: number) => new Date(Date.parse(utc) - west * 1000).toISOString().slice(0, 19);

const TZ = process.env.TZ;
beforeAll(() => void (process.env.TZ = 'Europe/Madrid'));
afterAll(() => {
  if (TZ === undefined) delete process.env.TZ;
  else process.env.TZ = TZ;
});

describe('CoreClock', () => {
  let zone: FakeZone;
  let now: string;
  let clock: CoreClock;
  beforeEach(() => {
    zone = new FakeZone();
    clock = new CoreClock(zone, () => new Date(now));
  });
  const at = (utc: string) => {
    now = utc;
    clock.update();
    return zone.west === null ? 'la del PC' : seen(utc, zone.west);
  };

  test('la hora que tiene la consola: la elegida, o la del PC', () => {
    now = '2026-12-13T09:15:30Z'; // las 10 en Madrid
    expect(clock.currentHour()).toBe(10);
    clock.setHour(22);
    expect(clock.currentHour()).toBe(22);
    clock.setHour(null);
    expect(clock.currentHour()).toBe(10);
  });

  test('mientras nadie elija una hora, no se toca nada', () => {
    expect(at('2026-12-13T09:15:30Z')).toBe('la del PC');
  });

  test('la hora elegida sustituye a la del PC, con sus minutos, sus segundos y su fecha', () => {
    clock.setHour(22);
    expect(at('2026-12-13T09:15:30Z')).toBe('2026-12-13T22:15:30');
    clock.setHour(8);
    expect(at('2026-12-13T21:15:30Z')).toBe('2026-12-13T08:15:30');
  });

  test('cuando el PC cambia de hora, la del juego se queda en la elegida', () => {
    clock.setHour(22);
    expect(at('2026-12-13T09:59:59Z')).toBe('2026-12-13T22:59:59');
    expect(at('2026-12-13T10:00:00Z')).toBe('2026-12-13T22:00:00');
  });

  test('a medianoche cambia la fecha y no la hora', () => {
    clock.setHour(22);
    expect(at('2026-12-13T22:59:59Z')).toBe('2026-12-13T22:59:59');
    expect(at('2026-12-13T23:00:00Z')).toBe('2026-12-14T22:00:00');
  });

  test('la noche del cambio de hora, en marzo y en octubre, la elegida no se mueve', () => {
    clock.setHour(8);
    expect(at('2026-03-29T00:30:00Z')).toBe('2026-03-29T08:30:00');
    expect(at('2026-03-29T01:30:00Z')).toBe('2026-03-29T08:30:00');
    expect(at('2026-10-25T00:30:00Z')).toBe('2026-10-25T08:30:00');
    expect(at('2026-10-25T01:30:00Z')).toBe('2026-10-25T08:30:00');
  });

  test('al volver a seguir al PC, la zona queda como estaba', () => {
    clock.setHour(22);
    at('2026-12-13T09:15:30Z');
    clock.setHour(null);
    expect(at('2026-12-13T09:15:31Z')).toBe('la del PC');
  });

  test('al descargar el núcleo, la zona queda como estaba', () => {
    clock.setHour(22);
    at('2026-12-13T09:15:30Z');
    clock.release();
    expect(zone.west).toBeNull();
  });

  test('solo escribe cuando hace falta: se llama en cada fotograma', () => {
    clock.setHour(22);
    at('2026-12-13T09:15:30Z');
    at('2026-12-13T09:15:31Z');
    at('2026-12-13T09:59:59Z');
    expect(zone.writes).toBe(1);
    at('2026-12-13T10:00:00Z');
    expect(zone.writes).toBe(2);
  });
});

describe('AzaharClock', () => {
  let now: string;
  let set: string[];
  let clock: AzaharClock;
  beforeEach(() => {
    set = [];
    clock = new AzaharClock(
      (ms) => set.push(new Date(ms + Date.UTC(2000, 0, 1)).toISOString()),
      () => new Date(now),
    );
  });
  const at = (utc: string) => {
    now = utc;
    clock.update();
    return set.at(-1);
  };

  test('sigue a la hora local del PC en cada fotograma: acelerado, la consola se adelantaría', () => {
    expect(at('2026-12-13T09:15:30.250Z')).toBe('2026-12-13T10:15:30.250Z');
    expect(at('2026-12-13T09:15:30.260Z')).toBe('2026-12-13T10:15:30.260Z');
    expect(at('2026-07-13T09:15:30.000Z')).toBe('2026-07-13T11:15:30.000Z');
    expect(clock.currentHour()).toBe(11);
  });

  test('la hora elegida sustituye a la del PC, con su fecha, y se puede volver', () => {
    clock.setHour(22);
    expect(at('2026-12-13T09:59:59.000Z')).toBe('2026-12-13T22:59:59.000Z');
    expect(at('2026-12-13T23:00:00.000Z')).toBe('2026-12-14T22:00:00.000Z');
    expect(clock.currentHour()).toBe(22);
    clock.setHour(null);
    expect(at('2026-12-13T09:15:30.000Z')).toBe('2026-12-13T10:15:30.000Z');
  });
});

describe('CoreClock en otras zonas horarias', () => {
  test.each(['America/Bogota', 'Asia/Kolkata', 'Pacific/Kiritimati', 'Pacific/Pago_Pago'])('%s', (tz) => {
    const before = process.env.TZ;
    process.env.TZ = tz;
    try {
      const zone = new FakeZone();
      const now = new Date('2026-12-13T09:15:30Z');
      const clock = new CoreClock(zone, () => now);
      clock.setHour(22);
      clock.update();
      const pad = (n: number) => String(n).padStart(2, '0');
      expect(seen(now.toISOString(), zone.west!)).toBe(`2026-12-${pad(now.getDate())}T22:${pad(now.getMinutes())}:30`);
    } finally {
      process.env.TZ = before;
    }
  });
});
