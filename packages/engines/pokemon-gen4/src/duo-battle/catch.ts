// Capturar en los salvajes en pareja (ADR 0050): los sitios del código de combate (el trozo 12 de HG/SS, el 16 de Platino, el 11 de Diamante) que se cambian
// cuando se carga un combate de salvajes en pareja, y solo entonces. Ese código se carga con cada combate: los demás no
// se tocan. Los nombres son los de github.com/pret/pokeheartgold:
// - `BattleControllerPlayer_SelectionScreenInput`: no deja abrir la mochila en el modo por conexión (`bagBlock`), y lo que
//   devuelve la mochila va directo a actuar (`bagResult`): con una Ball y dos salvajes, antes se elige a cuál.
// - `BattleControllerPlayer_ItemInput`: el blanco de la Ball es uno de los rivales al azar (`aim`).
// - `Task_GetPokemon`: lanza siempre al primero que quede (`battler`), y la captura acaba el combate y guarda el Pokémon en
//   el equipo del primer jugador (`caught`). `start` es su primer paso: donde se devuelve la Ball que se ha quedado sin blanco.
import { findAlternative } from '../patterns';
import { MemoryView, type MemoryPiece } from '@ss-link/core';
import { CodeFinder, type Overlay } from '@ss-link/system-nds';

interface Site {
  /** Desde el principio de la función. */
  at: number;
  /** Lo que tiene el juego ahí: si no está, la versión no es la esperada y no se toca nada. */
  game: number[];
}
/** Una llamada (`bl`) del juego: lo que interesa es adónde va. */
interface Call {
  at: number;
  call: true;
  follow?: Record<string, number>;
}

export const CATCH_FUNCTIONS = {
  selection: [
    {
      print: 'b5f8 b0a8 1c07 9107 .... .... 9019 1c38',
      reads: {
        /** `beq` a «Items can't be used here» si el combate es `LINK` o `FRONTIER`. */
        bagBlock: { at: 0x398, game: [0xd01d] },
        /** `movs r0, #13; strb r0, [r5]`: lo elegido en la mochila, a actuar. */
        bagResult: { at: 0x5e2, game: [0x200d, 0x7028] },
        /** `BattleCommand_EmitShowTargetSelectMenu`, el menú de elegir blanco de los movimientos. */
        targetMenu: { at: 0x55c, call: true },
      },
    },
    {
      // Platino empieza igual: se distingue por lo que hay en cada sitio.
      print: 'b5f8 b0a8 1c07 9107 .... .... 9019 1c38',
      reads: {
        bagBlock: { at: 0x378, game: [0xd01d] },
        bagResult: { at: 0x5c0, game: [0x200d, 0x7028] },
        targetMenu: { at: 0x53c, call: true },
      },
    },
    {
      // Diamante: tiene un paso menos, y los demás van uno antes.
      print: 'b5f8 b0ae 1c07 1c0e .... .... 9019 1c38 .... .... 9009 2400',
      reads: {
        bagBlock: { at: 0x28e, game: [0xd020] },
        bagResult: { at: 0x4c6, game: [0x200c, 0x7028] },
        targetMenu: { at: 0x44c, call: true },
      },
    },
  ],
  itemInput: [
    {
      print: 'b5f8 1c0c 1c22 32ec 6812 1c07 18a3 4a4b 5c9a 6662 .... .... 66e0',
      reads: {
        /** `Battler_GetRandomOpposingBattlerId`. */
        aim: { at: 0x14, call: true },
      },
    },
  ],
  getPokemon: [
    {
      print: 'b5f8 b0d6 1c0c 9004 6820 .... .... 9008 6820 .... .... 1c05 6820 .... .... 2701 9009 1c38 6866 .... .... 49cb 5c71 4208 d000 2703 6aa0 2821 d901',
      reads: {
        /** `tst; beq; movs r7, #3`: el primero que quede. */
        battler: { at: 0x2e, game: [0x4208, 0xd000, 0x2703] },
        /** El primer paso: `ldr r0, [r4, #0x24]; cmp r0, #0`. */
        start: { at: 0x8e, game: [0x6a60, 0x2800] },
        /** En el paso que mira el capturado, ya en `r0`: `adds r6, r0, #0; ldr r0, [r4]`. */
        caught: { at: 0x312, game: [0x1c06, 0x6820] },
        /** El final de un paso que suelta la tarea sin acabar el combate. */
        freeTail: { at: 0xc1a, game: [0x205e, 0x6861, 0x2200] },
        /** La salida de la función. */
        exit: { at: 0xc6e, game: [0xb056, 0xbdf8] },
        /** `ov07_02233ECC`: quita la Ball de la pantalla. */
        deleteBall: { at: 0x4cc, call: true },
        // En el paso que guarda lo capturado: las funciones con las que cada juego lo mete en su partida.
        /** `ov12_022567D4`: la Ball, el lugar y los datos del entrenador del primer jugador. */
        memoInBattle: { at: 0x906, call: true, follow: { memo: 0x50 } }, // sub_020720FC
        /** `Party_AddMon`. */
        partyAdd: { at: 0x970, call: true },
        /** `PCStorage_FindFirstBoxWithEmptySlot` y `PCStorage_PlaceMonInBoxFirstEmptySlot`. */
        findBox: { at: 0x9c6, call: true },
        placeInBox: { at: 0xa18, call: true },
        /** `BattleSystem_SetPokedexCaught`, que en el modo por conexión no apunta nada. */
        // Pokedex_SetMonCaughtFlag y Pokedex_SetMonSeenFlag (desde BattleSystem_SetPokedexSeen).
        dexCaughtInBattle: { at: 0x8fc, call: true, follow: { caughtFlag: 0x38, seenFlag: -0x26 } },
      },
    },
    {
      // Platino: sin el paso que guarda lo capturado en el Concurso de Bichos. La Ball de la ficha sale de un dato, no de una llamada.
      print: 'b5f8 b0d6 1c0c 9004 6820 .... .... 9008 6820 .... .... 1c05 6820 .... .... 2701 9009 1c38 6866 .... .... 49ca 5c71 4208 d000 2703 6aa0 2820 d901',
      reads: {
        battler: { at: 0x2e, game: [0x4208, 0xd000, 0x2703] },
        start: { at: 0x8c, game: [0x6a60, 0x2800] },
        caught: { at: 0x30e, game: [0x1c06, 0x6820] },
        freeTail: { at: 0xb3a, game: [0x205e, 0x6861, 0x2200] },
        exit: { at: 0xb96, game: [0xb056, 0xbdf8] },
        deleteBall: { at: 0x47c, call: true },
        memoInBattle: { at: 0x868, call: true, follow: { memo: 0x4e } },
        partyAdd: { at: 0x88c, call: true },
        findBox: { at: 0x8e2, call: true },
        placeInBox: { at: 0x934, call: true },
        dexCaughtInBattle: { at: 0x85e, call: true, follow: { caughtFlag: 0x38, seenFlag: -0x26 } },
      },
    },
    {
      // Diamante empieza igual que Platino: se distingue por lo que hay en cada sitio.
      print: 'b5f8 b0d6 1c0c 9004 6820 .... .... 9008 6820 .... .... 1c05 6820 .... .... 2701 9009 1c38 6866 .... .... 49ca 5c71 4208 d000 2703 6aa0 2820 d901',
      reads: {
        battler: { at: 0x2e, game: [0x4208, 0xd000, 0x2703] },
        start: { at: 0x8c, game: [0x6a60, 0x2800] },
        caught: { at: 0x30e, game: [0x1c06, 0x6820] },
        freeTail: { at: 0xad8, game: [0x205e, 0x6861, 0x2200] },
        exit: { at: 0xb34, game: [0xb056, 0xbdf8] },
        deleteBall: { at: 0x47c, call: true },
        memoInBattle: { at: 0x818, call: true, follow: { memo: 0x4e } },
        partyAdd: { at: 0x83c, call: true },
        findBox: { at: 0x892, call: true },
        placeInBox: { at: 0x8ce, call: true },
        dexCaughtInBattle: { at: 0x80e, call: true, follow: { caughtFlag: 0x38, seenFlag: -0x26 } },
      },
    },
  ],
} as const satisfies Record<string, readonly { print: string; reads: Record<string, Site | Call> }[]>;

export interface CatchSites {
  bagBlock: number;
  bagResult: number;
  aim: number;
  battler: number;
  start: number;
  caught: number;
  freeTail: number;
  exit: number;
  /** Funciones del juego a las que llama nuestro código. */
  targetMenu: number;
  randomTarget: number;
  deleteBall: number;
  memoInBattle: number;
  partyAdd: number;
  findBox: number;
  placeInBox: number;
  dexCaughtInBattle: number;
  memo: number;
  caughtFlag: number;
  seenFlag: number;
  /** El `beq` que hay en `bagBlock`. */
  bagShut: number;
  /** Los pasos de quien elige, que en cada juego llevan su número: a actuar, y esperar a que elija blanco. */
  act: number;
  pickTarget: number;
}

/** El número de un `movs r0, #n`, o null si la instrucción es otra. */
const r0From = (h: number) => (h >> 8 === 0x20 ? h & 0xff : null);

/** Los sitios en el código de combate de esta versión, o null si falta algo o no está como se espera. */
export function findCatchSites({ base, code }: Overlay): CatchSites | null {
  const dv = new DataView(code.buffer, code.byteOffset, code.byteLength);
  const half = (address: number) => (address >= base && address + 2 <= base + code.length ? dv.getUint16(address - base, true) : -1);
  const finder = new CodeFinder(new MemoryView({ name: 'overlay', base, size: code.length }, code));
  const out: Record<string, number> = {};
  for (const fn of Object.values(CATCH_FUNCTIONS)) {
    const there = (at: number, reads: Record<string, Site | Call>) =>
      Object.values(reads).every((site) => !('game' in site) || site.game.every((h, i) => half(at + site.at + i * 2) === h));
    const start = findAlternative<Record<string, Site | Call>>(finder, fn, there);
    if (start === null) return null;
    for (const [name, site] of Object.entries(start.reads)) {
      const at = start.at + site.at;
      if ('call' in site) {
        const to = finder.callAt(at);
        if (to === null) return null;
        // De `aim` interesa el sitio (se cambia) y adónde va (se llama); de las demás, solo adónde va.
        out[name] = name === 'aim' ? at : to;
        if (name === 'aim') out.randomTarget = to;
        for (const [key, offset] of Object.entries(site.follow ?? {})) {
          const target = finder.callAt(to + offset);
          if (target === null) return null;
          out[key] = target;
        }
      } else out[name] = at;
      // Tras pedir el menú de blanco (4 bytes de llamada), el juego apunta el paso que espera la respuesta.
      if (name === 'targetMenu') {
        const step = r0From(half(at + 4));
        if (step === null) return null;
        out.pickTarget = step;
      }
    }
  }
  out.bagShut = half(out.bagBlock);
  out.act = half(out.bagResult) & 0xff;
  return out as unknown as CatchSites;
}

/** `bl`: llama a `to` desde `at`. */
function callTo(at: number, to: number): Uint8Array {
  const offset = ((to & ~1) - (at + 4)) >> 1;
  return new Uint8Array(Uint16Array.of(0xf000 | ((offset >> 11) & 0x7ff), 0xf800 | (offset & 0x7ff)).buffer);
}

/** Dónde está cada parte de nuestro código, en Thumb. */
export interface CatchLabels {
  target: number;
  aim: number;
  start: number;
  caught: number;
}

/** Lo que se escribe en el código de combate, cuando se carga uno de salvajes en pareja. */
export function catchPatches(sites: CatchSites, labels: CatchLabels): MemoryPiece[] {
  const halves = (...h: number[]) => new Uint8Array(Uint16Array.from(h).buffer);
  return [
    // El mismo salto, sin condición: la mochila se abre.
    { address: sites.bagBlock, bytes: halves(0xe000 | (sites.bagShut & 0xff)) },
    { address: sites.bagResult, bytes: callTo(sites.bagResult, labels.target) },
    { address: sites.aim, bytes: callTo(sites.aim, labels.aim) },
    // `ldr r7, [r6, #0x6c]` (r6: `ctx`): el blanco que ha puesto `aim`.
    { address: sites.battler, bytes: halves(0x6ef7, 0x46c0, 0x46c0) },
    { address: sites.start, bytes: callTo(sites.start, labels.start) },
    { address: sites.caught, bytes: callTo(sites.caught, labels.caught) },
  ];
}

/**
 * «Sin sitio, no se lanza» (`ov08_02222B8C`, en la mochila: el trozo 8; el 13 en Platino y el 9 en Diamante). La mochila cuenta el equipo del combate, que en
 * pareja tiene 3 y nunca está lleno: la llamada a `Party_GetCount` pasa a contar el de la partida. La mochila se carga cada
 * vez que se abre, en el juego de cada uno: se mira en cada fotograma.
 */
export const ROOM = [
  {
    print: '6820 6921 .... .... 1c06 6820 .... .... 1c04 1c30 .... .... 2806 d111 1c20 .... .... 2812 d10c',
    /** La llamada a `Party_GetCount`, desde el principio de la huella. */
    reads: 0x14,
  },
] as const;

/** Dónde está esa llamada en la mochila de esta versión, y lo que hay ahí con `cmp r0, #6; bne` detrás. Null si no aparece una sola vez. */
export function findRoomSite({ base, code }: Overlay): { at: number; game: Uint8Array } | null {
  const finder = new CodeFinder(new MemoryView({ name: 'overlay', base, size: code.length }, code));
  const hit = findAlternative(finder, ROOM);
  if (!hit) return null;
  const at = hit.at + hit.reads;
  return { at, game: code.slice(at - base, at - base + 8) };
}

/** Lo que se escribe: la llamada, a lo nuestro. */
export const roomPatch = (at: number, count: number): MemoryPiece => ({ address: at, bytes: callTo(at, count) });
