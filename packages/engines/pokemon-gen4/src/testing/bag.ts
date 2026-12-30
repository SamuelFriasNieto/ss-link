// Lo que hay en la mochila según el propio juego. Al abrirla, el juego apunta en memoria dónde empieza cada bolsillo
// (`BagView` en github.com/pret/pokeheartgold): se lee por ahí, sin usar las posiciones del motor. Con ellas, un error de
// 32 bytes pasó todas las pruebas: se escribía y se leía en el mismo sitio equivocado (ADR 0030).
import type { MemoryView } from '@ss-link/core';

/** Los bolsillos, en el orden en que los enseña el juego. */
export const POCKET = { items: 0, medicine: 1, balls: 2, machines: 3, berries: 4, mail: 5, battle: 6, key: 7 } as const;
/** Los huecos que se miran: en HG/SS el de las Balls tiene más, pero se llenan por orden. */
const SLOTS = { [POCKET.key]: 50, [POCKET.items]: 165, [POCKET.balls]: 15 };
const POCKETS = 8;
const ENTRY = 12;

/**
 * Los objetos de un bolsillo, por su número, con la mochila abierta en pantalla. Null si no está abierta. `machines`: cuántos
 * huecos tiene el de las MT, lo único que cambia de un programa a otro.
 */
export function openBag(view: MemoryView, machines: number): ((pocket: 0 | 2 | 3 | 7) => number[]) | null {
  for (let a = 0x02200000; a < 0x023c0000; a += 4) {
    const slots = new Map<number, number>();
    for (let i = 0; i < POCKETS; i++) {
      const at = a + i * ENTRY;
      const id = view.u8(at + 8)!;
      if (id !== i || !view.contains(view.u32(at)!)) break;
      slots.set(id, view.u32(at)!);
    }
    if (slots.size < POCKETS) continue;
    const all = [...slots.values()];
    // Los ocho están en la misma mochila, que ocupa menos de 2 KiB.
    if (new Set(all).size < POCKETS || Math.max(...all) - Math.min(...all) > 0x800) continue;
    return (pocket) =>
      Array.from({ length: pocket === POCKET.machines ? machines : SLOTS[pocket] }, (_, i) => view.u16(slots.get(pocket)! + 4 * i)!).filter(
        (item) => item !== 0,
      );
  }
  return null;
}
