// El Pokémon sobre el que va un amigo que hace Surf (#133). El amigo sentado es solo su dibujo (178 o 179); lo de debajo
// es un efecto del mapa aparte, que crea `ov01_021FE7DC(personaje, x, z, dirección, sigue)` en el trozo del mapa de
// la ROM (`fieldOverlay` de su programa). Recibe cualquier personaje y, con `sigue` a 1, va con él: le sigue, sube y baja,
// y gira con él. Se borra solo en cuanto el personaje deja de existir. Nombres y direcciones de
// github.com/pret/pokeheartgold (`asm/overlay_01_021FE780.s`); en Platino es `SurfMountRenderer_HandleSurfBegin`. La huella
// aparece una sola vez en SoulSilver ES y EN y en Platino ES y EN.
import { findAlternative } from '../patterns';
import { type Memory, MemoryView } from '@ss-link/core';
import { CodeFinder, type Overlay } from '@ss-link/system-nds';

/** reads indica cuántos bytes se comparan para saber si el trozo está cargado. */
const PRINT = [{ print: 'b570 b08c 1c0c 1c16 aa05 2100 6011 6051 1c05 6091 9308 .... .... .... 9009 .... .... 900a 9810 950b 2800', reads: 22 }];

/** La función y sus primeros bytes en la ROM, o null si no aparece exactamente una vez. */
export function findSurfMount({ base, code }: Overlay): { at: number; head: Uint8Array } | null {
  const hit = findAlternative(new CodeFinder(new MemoryView({ name: 'overlay', base, size: code.length }, code)), PRINT);
  return hit && { at: hit.at, head: code.slice(hit.at - base, hit.at - base + hit.reads) };
}

export interface SurfMountDeps {
  memory: Memory;
  region: string;
  /** El trozo del mapa de esta ROM, o null si no lo tiene donde debe. */
  fieldCode(): Promise<Overlay | null>;
}

export class SurfMount {
  private found: ReturnType<typeof findSurfMount> | 'reading' = 'reading';

  constructor(private readonly deps: SurfMountDeps) {
    deps.fieldCode().then(
      (code) => (this.found = code && findSurfMount(code)),
      () => (this.found = null),
    );
  }

  /**
   * La función, para llamarla con `GameCaller`, o null: aún se está leyendo la ROM, el trozo del mapa no está cargado ahora
   * o en esta versión no aparece.
   */
  func(): number | null {
    const { found } = this;
    if (found === 'reading' || !found) return null;
    const now = this.deps.memory.read(this.deps.region, { address: found.at, length: found.head.length })?.raw;
    return now && now.every((b, i) => b === found.head[i]) ? found.at : null;
  }
}
