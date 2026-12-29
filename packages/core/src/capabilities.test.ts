import { describe, expect, test } from 'vitest';
import { CapabilityRegistry } from './capabilities';
import { defineKey, isUnavailable, unavailable } from './keys';

const PARTY = defineKey<{ who: string }>('test.party');

describe('CapabilityRegistry', () => {
  test('la del motor gana a la de la familia, se registren en el orden que sea', () => {
    const reg = new CapabilityRegistry();
    const family = { who: 'family' };
    const engine = { who: 'engine' };
    reg.provide(PARTY, engine, 'engine');
    reg.provide(PARTY, family, 'family');
    expect(reg.get(PARTY)).toBe(engine);
  });

  test('si se retira la del motor, queda la de la familia', () => {
    const reg = new CapabilityRegistry();
    const family = { who: 'family' };
    reg.provide(PARTY, family, 'family');
    reg.provide(PARTY, { who: 'engine' }, 'engine').dispose();
    expect(reg.get(PARTY)).toBe(family);
  });

  test('sin nadie que la ofrezca, no está disponible y dice por qué', () => {
    const got = new CapabilityRegistry().get(defineKey('x'));
    expect(isUnavailable(got)).toBe(true);
    expect(isUnavailable(got) && got.reason).toBe('No se puede en este juego');
  });

  test('un "no disponible" del motor no tapa la implementación genérica de la familia', () => {
    const reg = new CapabilityRegistry();
    const family = { who: 'family' };
    reg.provide(PARTY, family, 'family');
    reg.provide(PARTY, unavailable('No hay datos para esta versión (IPGE)'), 'engine');
    expect(reg.get(PARTY)).toBe(family);
  });

  test('si nadie la ofrece de verdad, gana el motivo más específico (el del motor)', () => {
    const reg = new CapabilityRegistry();
    reg.provide(PARTY, unavailable('No hay datos para esta versión (IPGE)'), 'engine');
    expect(reg.get(PARTY)).toEqual({ unavailable: true, reason: 'No hay datos para esta versión (IPGE)' });
  });
});
