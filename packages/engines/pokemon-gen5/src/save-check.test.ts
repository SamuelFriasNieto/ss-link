import { CapabilityRegistry, type CoreEvents, EventBus, isUnavailable, PortRegistry, SAVE_CHECK } from '@ss-link/core';
import { expect, test } from 'vitest';
import { gen5Engine } from './index';
import { cartridge, FakeSave } from './test/fake-save';

/** El motor, con o sin datos de esa versión: el formato es el mismo. */
function accepts(save: Uint8Array, gameCode = 'IRBS') {
  const rom = { sha1: '0', header: { title: 'POKEMON', gameCode }, systemId: 'nds' };
  const match = gen5Engine.identify(rom)!;
  const [capabilities, ports, events] = [new CapabilityRegistry(), new PortRegistry(), new EventBus<CoreEvents>()];
  const active = gen5Engine.activate({ locale: 'es', rom, match, capabilities, ports, events, memory: () => null }, match);
  const check = capabilities.get(SAVE_CHECK);
  active.dispose();
  if (isUnavailable(check)) throw new Error(check.reason);
  return check.accepts(save);
}
const save = () => new FakeSave().begin({}).seal(3);

test('una partida de Blanco y Negro con alguna copia entera, aunque no se conozca la versión', () => {
  expect(accepts(cartridge(save()))).toBe(true);
  expect(accepts(cartridge(null, save()))).toBe(true);
  expect(accepts(cartridge(save()), 'IRBJ')).toBe(true);
});

test('vacía o cortada, no', () => {
  expect(accepts(cartridge(null))).toBe(false);
  for (const size of [0, 10, 0x23000]) expect(accepts(cartridge(save()).slice(0, size))).toBe(false);
});
