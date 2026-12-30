// `--leer` y `until mem:`: unos bytes de la memoria del juego, para comprobar una dirección sin tener aún motor.
import type { MemoryPart, MemoryView } from '@ss-link/core';

/** Con `plus`, en `address` hay un puntero, y lo que se lee está a esa distancia de donde apunta. */
export interface Watch extends MemoryPart {
  plus?: number;
}

const FORM = /^(?:0x([0-9a-f]{1,8})|\[0x([0-9a-f]{1,8})\](?:\+(0x[0-9a-f]+|\d+))?):([1-9]\d*)$/i;

export function parseWatch(text: string): Watch {
  const [, fixed, pointer, plus = '0', length] = FORM.exec(text) ?? [];
  if (!length) throw new Error(`--leer debe ser <dirección>:<bytes>, p. ej. 0x08C79DA8:16, o [<puntero>]+<distancia>:<bytes>, no "${text}"`);
  return fixed ? { address: parseInt(fixed, 16), length: Number(length) } : { address: parseInt(pointer, 16), plus: Number(plus), length: Number(length) };
}

/** Dónde está ahora lo que se quiere leer, o null si el puntero aún no se puede leer o no apunta a nada. */
export function locate({ address, plus, length }: Watch, read: (part: MemoryPart) => MemoryView | null): MemoryPart | null {
  if (plus === undefined) return { address, length };
  const target = read({ address, length: 4 })?.u32(address);
  return target ? { address: target + plus, length } : null;
}

export const hex = (address: number) => `0x${address.toString(16).toUpperCase().padStart(8, '0')}`;

/** «0a 09» */
export const hexBytes = (bytes: Uint8Array) =>
  Buffer.from(bytes)
    .toString('hex')
    .replace(/..(?!$)/g, '$& ');

export const whereIs = ({ address, plus }: Watch) => (plus === undefined ? hex(address) : `[${hex(address)}]${plus ? `+${plus}` : ''}`);

export function describeBytes(watch: Watch, view: MemoryView | null): string {
  const found = view && watch.plus !== undefined ? ` (${hex(view.region.base)})` : '';
  return `${whereIs(watch)}${found}: ${view ? hexBytes(view.raw) : 'sin usar'}`;
}
