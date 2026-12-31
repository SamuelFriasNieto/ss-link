// La función con la que el juego cura el equipo (`HealParty` en github.com/pret/pokeheartgold, `use_item_on_mon.c`): la
// del Centro Pokémon, la de perder un combate y la del final de la Liga. Está en el código fijo, y se busca por su huella
// (ADR 0028): sus primeras instrucciones, con los datos que pide (172: si existe la especie; 164, 163 y 160: PS máximos,
// PS y estado). La misma en SoulSilver España y HeartGold Europa (0x02090C1C) y en Platino España (0x02097324). En Diamante
// y Perla España (0x0208519C) esos datos llevan un número menos, como los de `monData`.
import { findAlternative } from '../patterns';
import type { MemoryView } from '@ss-link/core';
import { CodeFinder } from '@ss-link/system-nds';

export const HEAL_PARTY = [
  {
    // HG/SS y Platino
    print:
      'b5f0 b083 9000 .... .... 2700 9001 2800 dd30 267f 9800 1c39 .... .... 21ac 2200 1c05 .... .... 2800 d020 1c28 21a4 2200 .... .... 9002 1c28 21a3 aa02 .... .... 2000 9002 1c28 21a0 aa02',
    reads: 0,
  },
  {
    // Diamante y Perla
    print:
      'b5f0 b083 9000 .... .... 2700 9001 2800 dd30 267f 9800 1c39 .... .... 21ab 2200 1c05 .... .... 2800 d020 1c28 21a3 2200 .... .... 9002 1c28 21a2 aa02 .... .... 2000 9002 1c28 219f aa02',
    reads: 0,
  },
];

/** `HealParty(party)`, o null si no aparece exactamente una vez. */
export const findHealParty = (code: MemoryView): number | null => findAlternative(new CodeFinder(code), HEAL_PARTY)?.at ?? null;
