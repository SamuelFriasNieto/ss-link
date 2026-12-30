// Qué cambia en la partida guardada al dar un jefe, comparada con la misma guardada sin dar nada: para comprobar que solo
// se escribe lo que se debe.
import type { Program, StoryProgram } from '../game';
import type { Boss } from '../story/bosses';
import { lastHalf } from '../story/cartridge';
import { storyTables } from '../story/tables';
import { texts } from '../texts';

export { halfIsValid, lastHalf, lastSaved } from '../story/cartridge';
export interface SaveChange {
  what: string;
  /** Lo da el jefe, o es lo que cambia siempre al guardar. */
  expected: boolean;
}

/** `without` y `given`: el cartucho entero, guardado desde el mismo estado sin dar nada y dando `bosses`. */
export function compareSaves(without: Uint8Array, given: Uint8Array, data: StoryProgram, bosses: readonly Boss[]): SaveChange[] {
  const { cartridgeSize, footer, blockHeader, profile, varsFlags } = data;
  const half = lastHalf(without, data);
  if (half === null || lastHalf(given, data) !== half) throw new Error('No hay un guardado que cuadre en la misma mitad de las dos partidas');
  const [a, b] = [without, given].map((s) => new DataView(s.buffer, s.byteOffset, s.byteLength));
  const changes: SaveChange[] = [];
  const add = (what: string, expected: boolean) => changes.push({ what, expected });

  const parts = bosses.flatMap((x) => [x, ...(x.steps ?? []), ...Object.values(x.editions ?? {})]);
  const set = new Set([
    ...parts.flatMap((c) => c.set ?? []),
    ...bosses.flatMap((x) => [...(x.tm ? [x.tm.flag] : []), ...[...(x.gym ?? []), ...(x.exit ? [x.exit.leader] : [])].map((t) => data.trainerFlagBase + t)]),
  ]);
  const clear = new Set(parts.flatMap((c) => c.clear ?? []));
  const vars = new Set(parts.flatMap((c) => [...(c.vars ?? []).map(([id]) => id), ...(c.add ?? []), ...(c.then ? [c.then.set[0]] : [])]));
  const badges = new Set(bosses.flatMap((x) => (x.badge ? [x.badge.bit] : [])));
  const items = parts.flatMap((c) => (c.items ?? []).map((i) => i.item));
  const tms = new Set([...items, ...bosses.flatMap((x) => (x.tm ? [x.tm.item] : []))]);
  const balls = new Set(bosses.flatMap((x) => (x.bonus ?? []).map((g) => g.item)));

  /** Los bytes que ya se han mirado por lo que significan. */
  const known = new Set<number>();
  const claim = (from: number, size: number) => {
    for (let i = 0; i < size; i++) known.add(from + i);
  };
  const at = (offset: number) => half + offset - blockHeader;
  const bits = (from: number, count: number, say: (bit: number, was: number, is: number) => void) => {
    for (let i = 0; i < count; i++) {
      const [was, is] = [a, b].map((dv) => (dv.getUint8(from + (i >> 3)) >> (i & 7)) & 1);
      if (was !== is) say(i, was, is);
    }
    claim(from, count / 8);
  };

  data.badges.forEach((offset, i) =>
    bits(at(profile.at + offset), 8, (bit, was, is) => add(`medalla ${8 * i + bit}: ${was} → ${is}`, is === 1 && badges.has(8 * i + bit))),
  );
  bits(at(varsFlags.at + varsFlags.vars * 2), varsFlags.flags, (id, was, is) => add(`marca ${id}: ${was} → ${is}`, (is ? set : clear).has(id)));
  for (let i = 0; i < varsFlags.vars; i++) {
    const [was, is] = [a, b].map((dv) => dv.getUint16(at(varsFlags.at) + 2 * i, true));
    if (was !== is) add(`variable ${varsFlags.varBase + i}: ${was} → ${is}`, vars.has(varsFlags.varBase + i));
  }
  claim(at(varsFlags.at), varsFlags.vars * 2);

  for (const [name, pocket, gives] of [
    ['objetos', data.itemPocket, new Set<number>()],
    ['objetos clave', data.keyPocket, new Set(items)],
    ['MT y MO', data.tmPocket, tms],
    ...(data.ballPocket ? [['Balls', data.ballPocket, balls] as const] : []),
  ] as const) {
    const [was, is] = [a, b].map((dv) => {
      const held = new Map<number, number>();
      for (let i = 0; i < pocket.slots; i++) {
        const item = dv.getUint16(at(pocket.at) + 4 * i, true);
        const quantity = dv.getUint16(at(pocket.at) + 4 * i + 2, true);
        if (item || quantity) held.set(item, (held.get(item) ?? 0) + quantity);
      }
      return held;
    });
    const before = changes.length;
    for (const item of new Set([...was.keys(), ...is.keys()])) {
      const [n, m] = [was.get(item) ?? 0, is.get(item) ?? 0];
      if (n !== m) add(`objeto ${item} (${name}): ${n} → ${m}`, gives.has(item) && m === n + 1);
    }
    const kept = (held: Map<number, number>) => [...held.keys()].filter((item) => was.has(item) && is.has(item)).join();
    if (kept(was) !== kept(is)) add(`orden de ${name}`, false);
    else if (changes.length === before && !sameBytes(without, given, at(pocket.at), pocket.slots * 4)) add(`huecos de ${name}`, false);
    claim(at(pocket.at), pocket.slots * 4);
  }

  const sum = half + cartridgeSize - footer.size + footer.crc;
  if (!sameBytes(without, given, sum, 2)) add('suma de comprobación', true);
  claim(sum, 2);

  // Lo demás, por tramos seguidos: ni el resto de la partida ni las cajas ni la otra mitad deben cambiar.
  for (let i = 0; i < Math.max(without.length, given.length); i++) {
    if (without[i] === given[i] || known.has(i)) continue;
    const from = i;
    while (i + 1 < given.length && without[i + 1] !== given[i + 1] && !known.has(i + 1)) i++;
    const inBlock = from >= half && i < half + cartridgeSize;
    const hex = (n: number) => `0x${(inBlock ? n - half + blockHeader : n).toString(16)}`;
    add(`${hex(from)}${i > from ? ` a ${hex(i)}` : ''} ${inBlock ? 'del bloque' : 'del cartucho'}`, false);
  }
  return changes;
}

const sameBytes = (a: Uint8Array, b: Uint8Array, from: number, size: number) => a.subarray(from, from + size).every((x, i) => x === b[from + i]);

export const bossesNamed = (program: Program, names: readonly string[]) => (storyTables(program, texts.es)?.bosses ?? []).filter((b) => names.includes(b.key));
