// Las funciones de Esmeralda que hacen falta para ejecutar código en el juego, con su dirección en la americana (la que da
// pokeemerald) y una huella con la que se encuentran en otra versión.
// Uso (desde la raíz): cd tools && npx tsx ../docs/research/esmeralda/emerald-functions.ts <rom americana> <otra rom> <pokeemerald.sym>
import { readFileSync } from 'node:fs';

export const ROM = 0x0800_0000;

/** Dirección y tamaño en `BPEE`. */
export const FUNCTIONS = {
  CB1_Overworld: [0x08085e04, 0x20], CB2_Overworld: [0x08085e5c, 0x2c], DoCB1_Overworld: [0x08085dac, 0x56],
  SaveObjectEvents: [0x08076e1c, 0x48], LoadObjectEvents: [0x08076e64, 0x48],
  DoesObjectCollideWithObjectAt: [0x08092e20, 0x7a], AreElevationsCompatible: [0, 0],
  SpawnSpecialObjectEventParameterized: [0x0808dc44, 0x68], RemoveObjectEvent: [0x0808d8b0, 0x14],
  PatchObjectPalette: [0, 0], GetAvailableObjectEventId: [0, 0], ObjectEventSetGraphicsId: [0x0808e3f8, 0x10a], ObjectEventSetHeldMovement: [0x080931c0, 0x48],
  GetObjectEventGraphicsInfo: [0, 0], GetObjectEventScriptPointerByObjectEventId: [0x0808f01c, 0x24],
  GetInteractedObjectEventScript: [0x0809c384, 0xd4], ScriptContext_SetupScript: [0x08098ef8, 0x38],
  ArePlayerFieldControlsLocked: [0x08098e6c, 0x0c], FieldEffectStart: [0x080b5b18, 0x48],
  HealPlayerParty: [0x080f9180, 0xc4], StandardWildEncounter: [0x080b5288, 0x284], TrySavingData: [0x08153338, 0x48],
} satisfies Record<string, readonly [number, number]>;
export type Name = keyof typeof FUNCTIONS;

/** Rellena las que faltan con el archivo de símbolos de pokeemerald. */
export function withSymbols(path: string): Record<Name, [number, number]> {
  const out = { ...FUNCTIONS } as unknown as Record<Name, [number, number]>;
  for (const line of readFileSync(path, 'utf8').split('\n')) {
    const [at, , size, name] = line.trim().split(' ');
    if (name in out) out[name as Name] = [parseInt(at, 16), parseInt(size, 16)];
  }
  return out;
}

const isBl = (a: number, b: number) => (a & 0xf800) === 0xf000 && (b & 0xf800) === 0xf800;
const isRomPointer = (v: number) => v >= ROM && v < ROM + 0x0100_0000;

/** Los sitios de `there` donde está el mismo código, sin mirar adónde llaman los `bl` ni los punteros a la ROM. */
export function find(here: DataView, there: DataView, at: number, size: number): number[] {
  const from = at - ROM;
  const checks: [number, number][] = [];
  /** Los punteros a la ROM: el otro tiene que llevar también uno. */
  const pointers: number[] = [];
  /** Los `bl`: el otro, también. */
  const calls: number[] = [];
  const skip = new Set<number>();
  for (let i = 0; i + 4 <= size; i += 2) {
    if (isBl(here.getUint16(from + i, true), here.getUint16(from + i + 2, true)) && !skip.has(i)) {
      calls.push(i);
      skip.add(i).add(i + 2);
    }
  }
  for (let i = 0; i + 4 <= size; i += 4) {
    if (!skip.has(i) && !skip.has(i + 2) && isRomPointer(here.getUint32(from + i, true))) {
      pointers.push(i);
      skip.add(i).add(i + 2);
    }
  }
  for (let i = 0; i + 2 <= size; i += 2) if (!skip.has(i)) checks.push([i, here.getUint16(from + i, true)]);
  const out: number[] = [];
  for (let base = 0; base + size <= there.byteLength; base += 4) {
    if (checks.every(([i, v]) => there.getUint16(base + i, true) === v) &&
      pointers.every((i) => isRomPointer(there.getUint32(base + i, true))) &&
      calls.every((i) => isBl(there.getUint16(base + i, true), there.getUint16(base + i + 2, true)))) out.push(base + ROM);
  }
  return out;
}

export const open = (path: string) => {
  const b = readFileSync(path);
  return new DataView(b.buffer, b.byteOffset, b.byteLength);
};

if (process.argv[1]?.endsWith('emerald-functions.ts')) {
  const [en, other, symbols] = process.argv.slice(2);
  const [here, there] = [open(en), open(other)];
  const all = withSymbols(symbols);
  for (const [name, [at, size]] of Object.entries(all)) {
    const found = find(here, there, at, size);
    console.log(`${name.padEnd(46)} 0x${at.toString(16).padStart(8, '0')} +0x${size.toString(16)}  →  ${found.map((f) => `0x${f.toString(16).padStart(8, '0')}`).join(', ') || '¡nada!'}`);
  }
}
