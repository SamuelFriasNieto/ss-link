import { CapabilityRegistry, type CoreEvents, EventBus, isUnavailable, PortRegistry, SAVE_CHECK } from '@ss-link/core';
import { expect, test } from 'vitest';
import { gen6Engine } from './index';
import { fakeSave, PLACE, SAVE_SIZE } from './test/fake-save';

function accepts(save: Uint8Array) {
  const rom = { sha1: '0', header: { title: 'Pokémon', gameCode: 'EK2A' }, systemId: '3ds' };
  const match = gen6Engine.identify(rom)!;
  const [capabilities, ports, events] = [new CapabilityRegistry(), new PortRegistry(), new EventBus<CoreEvents>()];
  const active = gen6Engine.activate({ locale: 'es', rom, match, capabilities, ports, events, memory: () => null }, match);
  const check = capabilities.get(SAVE_CHECK);
  active.dispose();
  if (isUnavailable(check)) throw new Error(check.reason);
  return check.accepts(save);
}

test('una partida de X e Y entera', () => {
  expect(accepts(fakeSave(8))).toBe(true);
});

test('de otro tamaño (la de Rubí Omega mide más), vacía o con un bloque roto, no', () => {
  const longer = new Uint8Array(0x76000);
  longer.set(fakeSave(8));
  expect(accepts(longer)).toBe(false);
  expect(accepts(new Uint8Array(SAVE_SIZE))).toBe(false);
  expect(accepts(new Uint8Array(0))).toBe(false);
  const broken = fakeSave(8);
  broken[PLACE + 5] ^= 1;
  expect(accepts(broken)).toBe(false);
});
