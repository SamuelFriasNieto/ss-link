// El código de un combate en pareja, de mentira, para los tests: cada función con su huella, puesta donde se diga y con
// los saltos y las constantes que la distinguen de las que empiezan igual.
import { CATCH_FUNCTIONS, ROOM } from '../duo-battle/catch';
import { type BattleFunction, PRINTS, type WildFunction, wildPrints } from '../duo-battle/functions';

export const FAKE_POINTERS = { commands: 0x021d416c, sync: 0x021d418c, linkSetup: 0x0203f000, pokedexGet: 0x0203f100 };

/** Dónde va cada función, a partir de `from`: separadas, y en un múltiplo de 4. */
export function fakeLayout(from = 0x02030000): Record<BattleFunction, number> {
  return Object.fromEntries((Object.keys(PRINTS) as BattleFunction[]).map((name, i) => [name, from + i * 0x200])) as Record<BattleFunction, number>;
}

/** Las que en Diamante son otro código que en HG/SS y que en Platino, medidas en `ADAS` (#274): su huella es la última de la lista. */
export const DIAMOND_PRINTS: readonly BattleFunction[] = [
  'netId',
  'isConnected',
  'sendRoom',
  'packetSize',
  'newSetup',
  'music',
  'encounterTask',
  'blackout',
  'setMove',
  'createTrainerMon',
];

/** La huella de una función en esa forma. En Diamante, las que no son suyas son las de Platino. */
function printOf(name: BattleFunction, form: number) {
  const options: readonly (typeof PRINTS)[BattleFunction][number][] = PRINTS[name];
  const others = DIAMOND_PRINTS.includes(name) ? options.length - 1 : options.length;
  return form === 2 ? options[options.length - 1] : options[Math.min(form, others - 1)];
}

/** Escribe ese código con `put16` y `put32`. `skip`: las que faltan en esta versión. `form`: cuál de sus huellas lleva cada función que tiene varias (0, HG/SS; 1, Platino; 2, Diamante). */
export function writeFakeCode(
  layout: Record<BattleFunction, number>,
  put16: (address: number, value: number) => void,
  put32: (address: number, value: number) => void,
  skip: readonly BattleFunction[] = [],
  form = 0,
): void {
  const call = (at: number, to: number) => {
    const offset = to - (at + 4);
    put16(at, 0xf000 | ((offset >> 12) & 0x7ff));
    put16(at + 2, 0xf800 | ((offset >> 1) & 0x7ff));
  };
  /** La constante del `ldr rX, [pc, …]` que hay en `at`. */
  const literal = (at: number, half: number, value: number) => put32(((at + 4) & ~3) + (half & 0xff) * 4, value);
  const prints = Object.fromEntries((Object.keys(PRINTS) as BattleFunction[]).map((n) => [n, printOf(n, form).print.split(' ')])) as Record<
    BattleFunction,
    string[]
  >;
  for (const name of Object.keys(PRINTS) as BattleFunction[]) {
    if (skip.includes(name)) continue;
    prints[name].forEach((h, i) => {
      const at = layout[name] + i * 2;
      if (h !== '....') put16(at, parseInt(h, 16));
      else if (
        prints[name]
          .slice(0, i)
          .reverse()
          .findIndex((x) => x !== '....') %
          2 <=
        0
      )
        call(at, 0x02000100);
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
  if (has('syncInit')) literal(at('syncInit', 1), parseInt(prints.syncInit[1], 16), FAKE_POINTERS.sync);
  if (has('syncFree')) literal(at('syncFree', 1), 0x4804, FAKE_POINTERS.sync);
  if (has('callEncounter')) literal(at('callEncounter', 9), 0x4902, layout.encounterTask | 1);
  // Dentro de `fillLinkSetup`, la función que hace el trabajo, y en ella `Save_Pokedex_Get(partida)`.
  if (has('fillLinkSetup')) {
    call(at('fillLinkSetup', 11), FAKE_POINTERS.linkSetup);
    put16(FAKE_POINTERS.linkSetup + 0x22, 0x68c0);
    call(FAKE_POINTERS.linkSetup + 0x24, FAKE_POINTERS.pokedexGet);
  }
}

/** La función de una lista de huellas en esa forma (0, HG/SS; 1, Platino; 2, Diamante); si no hay tantas, la última. */
const inForm = <T>(options: readonly T[], form: number): T => options[form] ?? options[options.length - 1];

/** Dónde está escrito a qué tarea pasa el encuentro de andar que hay en `walkEncounter`. */
export const wildTaskAt = (walkEncounter: number, form = 0): number =>
  ((walkEncounter + inForm(wildPrints(0).walkEncounter, form).reads + 4) & ~3) + (form ? 3 : 4) * 4;

/** Las funciones de los salvajes en pareja, de mentira: `Task_WildEncounter`, la que la crea al andar, con su literal, y las otras. */
export function writeFakeWildCode(
  at: Record<WildFunction, number>,
  put16: (address: number, value: number) => void,
  put32: (address: number, value: number) => void,
  { pointsTo = at.wildTask | 1, form = 0, part = 21 } = {},
): void {
  const prints = wildPrints(part);
  for (const name of ['wildTask', 'walkEncounter', 'createMon', 'roamers'] as const)
    inForm<{ print: string }>(prints[name], form)
      .print.split(' ')
      .forEach((h, i) => h !== '....' && put16(at[name] + i * 2, parseInt(h, 16)));
  put16(at.walkEncounter + inForm(prints.walkEncounter, form).reads, form ? 0x4903 : 0x4904);
  put32(wildTaskAt(at.walkEncounter, form), pointsTo);
}

/** El trozo 12 de mentira para capturar: dónde lo carga el juego y lo que ocupa. */
export const BATTLE_OVERLAY_BASE = 0x02237900;
const BASE = BATTLE_OVERLAY_BASE;
const SIZE = 0x40000;
/** Dónde va cada función en el trozo de mentira. */
export const CATCH_AT = { selection: 0x02248888, itemInput: 0x0224ab30, getPokemon: 0x022465e8 };

/** El trozo 12 de mentira: cada función con su huella y, en cada sitio, lo que tiene el juego. */
export function fakeBattleOverlay({ skip = null as keyof typeof CATCH_AT | null, wrong = false, form = 0 } = {}) {
  const code = new Uint8Array(SIZE);
  const dv = new DataView(code.buffer);
  const put = (address: number, halves: number[]) => halves.forEach((h, i) => dv.setUint16(address - BASE + i * 2, h, true));
  const call = (at: number, to: number) => {
    const off = (to - (at + 4)) >> 1;
    put(at, [0xf000 | ((off >> 11) & 0x7ff), 0xf800 | (off & 0x7ff)]);
  };
  const { selection, itemInput, getPokemon } = CATCH_FUNCTIONS;
  const fns = { selection: inForm(selection, form), itemInput: inForm(itemInput, form), getPokemon: inForm(getPokemon, form) };
  for (const [name, fn] of Object.entries(fns) as [keyof typeof fns, (typeof fns)[keyof typeof fns]][]) {
    if (name === skip) continue;
    put(
      CATCH_AT[name],
      fn.print.split(' ').map((h) => (h === '....' ? 0 : parseInt(h, 16))),
    );
    for (const site of Object.values(fn.reads)) if ('game' in site) put(CATCH_AT[name] + site.at, site.game);
  }
  call(CATCH_AT.selection + fns.selection.reads.targetMenu.at, 0x0226303c);
  put(CATCH_AT.selection + fns.selection.reads.targetMenu.at + 4, [form === 2 ? 0x2005 : 0x2006]);
  call(CATCH_AT.itemInput + fns.itemInput.reads.aim.at, 0x02253de0);
  call(CATCH_AT.getPokemon + fns.getPokemon.reads.deleteBall.at, 0x02233f0c);
  const sites = fns.getPokemon.reads;
  for (const [name, to] of [
    ['memoInBattle', 0x02256814],
    ['partyAdd', 0x02074524],
    ['findBox', 0x02073d54],
    ['placeInBox', 0x02073bfc],
    ['dexCaughtInBattle', 0x0223c330],
  ] as const)
    call(CATCH_AT.getPokemon + sites[name].at, to);
  // Las que se llaman desde esas: los datos de entrenador y las marcas de la Pokédex.
  call(0x02256814 + sites.memoInBattle.follow.memo, 0x020720fc);
  call(0x0223c330 + 0x38, 0x0202a434);
  call(0x0223c330 - 0x26, 0x0202a36c);
  if (wrong) put(CATCH_AT.getPokemon + fns.getPokemon.reads.caught.at, [0x4770]);
  return { base: BASE, code };
}

/** La mochila de mentira (el trozo 8), con la llamada que cuenta el equipo. */
export const BAG_OVERLAY_BASE = 0x0221be60;
export const ROOM_AT = BAG_OVERLAY_BASE + 0x6f06 + ROOM[0].reads;
export function fakeBagOverlay() {
  const code = new Uint8Array(0x10000);
  const dv = new DataView(code.buffer);
  ROOM[0].print.split(' ').forEach((h, i) => dv.setUint16(0x6f06 + i * 2, h === '....' ? 0xf000 : parseInt(h, 16), true));
  return { base: BAG_OVERLAY_BASE, code };
}
