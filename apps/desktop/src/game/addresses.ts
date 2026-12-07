import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export interface FieldRef {
  base: number;
  offsets: number[];
  type: 'u8' | 'u16' | 'u32';
}

export interface AddressTable {
  game: string;
  notes?: string;
  fields: {
    mapId?: FieldRef;
    x?: FieldRef;
    y?: FieldRef;
    party?: { base: number; offsets: number[] };
  };
}

function num(v: unknown, where: string): number {
  const n = typeof v === 'number' ? v : typeof v === 'string' && /^(0x[0-9a-f]+|\d+)$/i.test(v.trim()) ? Number(v.trim()) : NaN;
  if (!Number.isInteger(n) || n < 0) throw new Error(`Tabla de direcciones: valor inválido en ${where}: ${JSON.stringify(v)}`);
  return n;
}

// JSON sin validar: se trata como registro genérico y se valida campo a campo.
type Json = Record<string, unknown> & { [k: string]: any }; // eslint-disable-line @typescript-eslint/no-explicit-any

function chain(v: Json, where: string): { base: number; offsets: number[] } {
  if (typeof v !== 'object' || v === null) throw new Error(`Tabla de direcciones: ${where} debe ser un objeto`);
  const offsets = v.offsets ?? [];
  if (!Array.isArray(offsets)) throw new Error(`Tabla de direcciones: ${where}.offsets debe ser una lista`);
  return { base: num(v.base, `${where}.base`), offsets: offsets.map((o: unknown, i: number) => num(o, `${where}.offsets[${i}]`)) };
}

function field(v: Json, where: string): FieldRef {
  const type = v?.type ?? 'u16';
  if (!['u8', 'u16', 'u32'].includes(type)) throw new Error(`Tabla de direcciones: ${where}.type debe ser u8, u16 o u32`);
  return { ...chain(v, where), type };
}

export function parseAddressTable(json: unknown): AddressTable {
  const j = json as Json;
  if (typeof j?.game !== 'string') throw new Error('Tabla de direcciones: falta "game"');
  const f = j.fields ?? {};
  const fields: AddressTable['fields'] = {};
  for (const k of ['mapId', 'x', 'y'] as const) if (f[k] !== undefined) fields[k] = field(f[k], k);
  if (f.party !== undefined) fields.party = chain(f.party, 'party');
  return { game: j.game, ...(typeof j.notes === 'string' ? { notes: j.notes } : {}), fields };
}

export function loadAddressTable(dataDir: string, gameCode: string): AddressTable | null {
  const path = join(dataDir, 'roms', `${gameCode}.json`);
  if (!existsSync(path)) return null;
  return parseAddressTable(JSON.parse(readFileSync(path, 'utf8')));
}

/** Código de 4 letras del juego en la cabecera de la ROM (bytes 0x0C-0x0F). SoulSilver España = IPGS. */
export function gameCodeFromRom(rom: Uint8Array): string {
  return String.fromCharCode(...rom.subarray(0x0c, 0x10));
}
