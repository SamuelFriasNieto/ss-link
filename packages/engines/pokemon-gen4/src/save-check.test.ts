import { CapabilityRegistry, type CoreEvents, EventBus, isUnavailable, PortRegistry, SAVE_CHECK } from '@ss-link/core';
import { expect, test } from 'vitest';
import { crc16 } from '@ss-link/family-pokemon';
import { gen4Engine } from './index';

/** El motor, con o sin datos de esa versión: el formato es del programa. */
function accepts(gameCode: string, save: Uint8Array) {
  const rom = { sha1: '0', header: { title: 'POKEMON', gameCode }, systemId: 'nds' };
  const match = gen4Engine.identify(rom)!;
  const [capabilities, ports, events] = [new CapabilityRegistry(), new PortRegistry(), new EventBus<CoreEvents>()];
  const active = gen4Engine.activate({ locale: 'es', rom, match, capabilities, ports, events, memory: () => null }, match);
  const check = capabilities.get(SAVE_CHECK);
  active.dispose();
  if (isUnavailable(check)) throw new Error(check.reason);
  return check.accepts(save);
}

/** Lo que ocupa la partida de cada programa, y en su pie: dónde va el tamaño y dónde la suma. */
const FORMATS = {
  hgss: { size: 63016, footer: 16, length: 4, crc: 14 },
  platinum: { size: 53036, footer: 20, length: 8, crc: 18 },
  diamond: { size: 49408, footer: 20, length: 8, crc: 18 },
};
function cartridge({ size, footer, length, crc }: (typeof FORMATS)['hgss'], at = 0) {
  const sram = new Uint8Array(0x80000).fill(0xff);
  const [dv, end] = [new DataView(sram.buffer), at + size - footer];
  sram.fill(7, at, end);
  dv.setUint32(end + length, size, true);
  dv.setUint16(end + crc, crc16(sram.subarray(at, end)), true);
  return sram;
}

test.each([
  ['IPGS', 'hgss'],
  ['IPKJ', 'hgss'], // sin datos de esa versión
  ['CPUS', 'platinum'],
  ['ADAS', 'diamond'],
] as const)('%s acepta las suyas, en cualquiera de las dos mitades, y no las de los otros programas', (code, own) => {
  for (const [name, format] of Object.entries(FORMATS)) {
    expect(accepts(code, cartridge(format)), name).toBe(name === own);
    expect(accepts(code, cartridge(format, 0x40000)), name).toBe(name === own);
  }
});

test('vacía o cortada, no', () => {
  expect(accepts('IPGS', new Uint8Array(0x80000).fill(0xff))).toBe(false);
  for (const size of [0, 10, 60000]) expect(accepts('IPGS', cartridge(FORMATS.hgss).slice(0, size))).toBe(false);
});
