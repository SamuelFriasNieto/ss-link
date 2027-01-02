// Lo que `tools/emerald` necesita para probar la historia compartida: poner a la partida en un momento y mirar quién hay.
import type { Memory } from '@ss-link/core';
import { nameBosses, TMS_GEN3 } from '@ss-link/family-pokemon';
import { BOSSES } from '../story/bosses';
import { texts } from '../texts';
import { firstBlock, latest, LAYOUT, POCKETS } from './save-diff';

export const bossesEmerald = nameBosses(BOSSES, texts.es.story, TMS_GEN3);

/** Los punteros a los dos bloques de la partida, los personajes del mapa y si el jugador está parado. */
const AT = { block1: 0x03005d8c, block2: 0x03005d90, objects: 0x02037350, locked: 0x03000f2c };
const OBJECT = { size: 0x24, count: 16, id: 0x08 };
const PLAYER = 0xff;
const KEY = 0xac;

/** El mapa donde se guardó. */
export function savedMapEmerald(sram: Uint8Array): number {
  const block = firstBlock(latest(sram).parts);
  return (block[4] << 8) | block[5];
}

export interface Moment {
  set?: readonly number[];
  clear?: readonly number[];
  vars?: readonly (readonly [number, number])[];
  /** Objetos clave que tiene que llevar. */
  items?: readonly number[];
}

export function progressEmerald(emu: Memory) {
  const view = (address: number, length: number) => {
    const raw = emu.read('main', { address, length })!.raw;
    return new DataView(raw.buffer, raw.byteOffset, length);
  };
  const block = () => view(AT.block1, 4).getUint32(0, true);
  const half = (at: number, value: number) => emu.write('main', block() + at, new Uint8Array(Uint16Array.of(value).buffer));
  const variable = (id: number) => view(block() + LAYOUT.vars + 2 * (id - LAYOUT.firstVar), 2).getUint16(0, true);
  const flag = (id: number) => ((view(block() + LAYOUT.flags + (id >> 3), 1).getUint8(0) >> (id & 7)) & 1) === 1;
  const setFlag = (id: number, on: boolean) => {
    const at = block() + LAYOUT.flags + (id >> 3);
    const was = view(at, 1).getUint8(0);
    emu.write('main', at, Uint8Array.of(on ? was | (1 << (id & 7)) : was & ~(1 << (id & 7))));
  };
  const give = (item: number) => {
    const [at, slots] = POCKETS['objetos clave'];
    const pocket = view(block() + at, slots * 4);
    const items = Array.from({ length: slots }, (_, i) => pocket.getUint16(4 * i, true));
    if (items.includes(item)) return;
    const slot = items.indexOf(0);
    half(at + 4 * slot, item);
    half(at + 4 * slot + 2, 1 ^ view(view(AT.block2, 4).getUint32(0, true) + KEY, 2).getUint16(0, true));
  };
  const put = ({ set = [], clear = [], vars = [], items = [] }: Moment) => {
    for (const id of set) setFlag(id, true);
    for (const id of clear) setFlag(id, false);
    for (const [id, value] of vars) half(LAYOUT.vars + 2 * (id - LAYOUT.firstVar), value);
    items.forEach(give);
  };
  return {
    variable,
    flag,
    put,
    /** Justo antes de vencer a ese jefe: con lo que pide, y sin nada de lo que él cambia. */
    before(key: string) {
      const boss = bossesEmerald.find((b) => b.key === key)!;
      put({ set: [...(boss.clear ?? []), ...(boss.exit?.clear ?? [])], clear: [...(boss.set ?? []), ...(boss.badge ? [LAYOUT.badge + boss.badge.bit] : [])] });
      for (const c of boss.ready ?? []) {
        if ('badge' in c) put({ set: [LAYOUT.badge + c.badge] });
        if ('flag' in c) put({ set: [c.flag] });
        if ('item' in c) put({ items: [c.item] });
        if ('var' in c && variable(c.var) < c.min) put({ vars: [[c.var, c.min]] });
      }
    },
    /** Un guion o un menú tienen parado al jugador. */
    busy: () => view(AT.locked, 1).getUint8(0) !== 0,
    /** Los números de los personajes que hay creados. */
    people: () => {
      const all = view(AT.objects, OBJECT.count * OBJECT.size);
      return Array.from({ length: OBJECT.count }, (_, i) => i * OBJECT.size)
        .filter((at) => all.getUint8(at) & 1)
        .map((at) => all.getUint8(at + OBJECT.id))
        .filter((id) => id !== PLAYER);
    },
  };
}
