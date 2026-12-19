// El código de un combate en pareja, de mentira, para los tests: cada función con su huella, puesta donde se diga y con
// los saltos y las constantes que la distinguen de las que empiezan igual.
import { type BattleFunction, PRINTS, WALK_READS_TASK, WILD_PRINTS } from '../duo-battle/functions';

export const FAKE_POINTERS = { commands: 0x021d416c, sync: 0x021d418c };

/** Dónde va cada función, a partir de `from`: separadas, y en un múltiplo de 4. */
export function fakeLayout(from = 0x02030000): Record<BattleFunction, number> {
  return Object.fromEntries((Object.keys(PRINTS) as BattleFunction[]).map((name, i) => [name, from + i * 0x200])) as Record<BattleFunction, number>;
}

/** Escribe ese código con `put16` y `put32`. `skip`: las que faltan en esta versión. */
export function writeFakeCode(
  layout: Record<BattleFunction, number>,
  put16: (address: number, value: number) => void,
  put32: (address: number, value: number) => void,
  skip: readonly BattleFunction[] = [],
): void {
  const call = (at: number, to: number) => {
    const offset = to - (at + 4);
    put16(at, 0xf000 | ((offset >> 12) & 0x7ff));
    put16(at + 2, 0xf800 | ((offset >> 1) & 0x7ff));
  };
  /** La constante del `ldr rX, [pc, …]` que hay en `at`. */
  const literal = (at: number, half: number, value: number) => put32(((at + 4) & ~3) + (half & 0xff) * 4, value);
  const prints = Object.fromEntries(Object.entries(PRINTS).map(([n, p]) => [n, p.split(' ')])) as Record<BattleFunction, string[]>;
  for (const name of Object.keys(PRINTS) as BattleFunction[]) {
    if (skip.includes(name)) continue;
    prints[name].forEach((h, i) => {
      const at = layout[name] + i * 2;
      if (h !== '....') put16(at, parseInt(h, 16));
      else if (prints[name].slice(0, i).reverse().findIndex((x) => x !== '....') % 2 <= 0) call(at, 0x02000100);
    });
  }
  const at = (name: BattleFunction, half: number) => layout[name] + half * 2;
  const has = (name: BattleFunction) => !skip.includes(name);
  if (has('connectedCount')) call(at('connectedCount', 5), layout.isConnected);
  if (has('encounterTask')) call(at('encounterTask', 30), layout.freeEncounter);
  if (has('dispatch')) {
    put16(at('dispatch', 12), 0x4813);
    literal(at('dispatch', 12), 0x4813, FAKE_POINTERS.commands);
  }
  if (has('freeCommands')) literal(at('freeCommands', 1), 0x4805, FAKE_POINTERS.commands);
  if (has('syncInit')) literal(at('syncInit', 1), 0x4913, FAKE_POINTERS.sync);
  if (has('syncFree')) literal(at('syncFree', 1), 0x4804, FAKE_POINTERS.sync);
  if (has('callEncounter')) literal(at('callEncounter', 9), 0x4902, layout.encounterTask | 1);
}

/** Las dos funciones de los salvajes en pareja, de mentira: `Task_WildEncounter` y la que la crea al andar, con su literal. */
export function writeFakeWildCode(
  at: Record<keyof typeof WILD_PRINTS, number>,
  put16: (address: number, value: number) => void,
  put32: (address: number, value: number) => void,
  { pointsTo = at.wildTask | 1 } = {},
): void {
  for (const name of ['wildTask', 'walkEncounter', 'createMon'] as const) WILD_PRINTS[name].split(' ').forEach((h, i) => h !== '....' && put16(at[name] + i * 2, parseInt(h, 16)));
  const reads = at.walkEncounter + WALK_READS_TASK;
  put16(reads, 0x4904);
  put32(((reads + 4) & ~3) + 4 * 4, pointsTo);
}
