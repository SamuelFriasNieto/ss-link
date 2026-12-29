// `--leer`: unos bytes de la memoria del juego en cada captura, para comprobar una dirección sin tener aún motor.
import type { MemoryPart, MemoryView } from '@ss-link/core';

export function parseWatch(text: string): MemoryPart {
  const [, address, length] = /^0x([0-9a-f]{1,8}):([1-9]\d*)$/i.exec(text) ?? [];
  if (!address) throw new Error(`--leer debe ser <dirección>:<bytes>, p. ej. 0x08C79DA8:16, no "${text}"`);
  return { address: parseInt(address, 16), length: Number(length) };
}

export const hex = (address: number) => `0x${address.toString(16).toUpperCase().padStart(8, '0')}`;

export function describeBytes({ address }: MemoryPart, view: MemoryView | null): string {
  return `${hex(address)}: ${view ? Buffer.from(view.raw).toString('hex').replace(/..(?!$)/g, '$& ') : 'sin usar'}`;
}
