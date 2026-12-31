// El repelente constante en Esmeralda (ADR 0065). Sus tablas de salvajes están en la ROM, pero al andar el juego mira antes un
// interruptor que él no pone nunca: con eso no sale nadie. Los pasos del Repelente son los de la familia.
import type { Locale } from '@ss-link/core';
import { GameRepel, type Repel } from '@ss-link/family-pokemon';
import { program } from './game';
import { type Field, readField } from './overworld/field';
import { type Game, u32, view } from './readers';

/** No hay ninguna tabla cargada a la que quitarle las tasas. */
const NO_TABLE = { size: 0, rates: [], width: 1, same: [] };

export function gameRepel(game: Game, locale: Locale): Repel {
  const { memory, region, version } = game;
  const write = (address: number, bytes: Uint8Array) => memory.write(region, address, bytes);
  /** El mapa en marcha, leído una vez en cada `apply`. */
  let field: Field | null = null;
  const steps = new GameRepel(NO_TABLE, {
    locale,
    read: (address, length) => view(game, address, length)?.raw ?? null,
    write,
    unknown: () => false,
    field: () => field && { map: field.map, busy: field.busy, table: null },
    steps() {
      // Sin rutina de VBlank, el juego puede estar cambiando el bloque de sitio.
      const block = u32(game, version.main + program.vblank) ? u32(game, version.saveBlock1) : 0;
      return block ? block + program.repel : null;
    },
    romTables: () => [],
  });
  return {
    apply(mode) {
      field = readField(game);
      const wanted = mode === 'all' ? 1 : 0;
      // Se mira siempre: un estado guardado puede traerlo de otra manera.
      if (field && view(game, version.wildDisabled, 1)?.raw[0] !== wanted) write(version.wildDisabled, Uint8Array.of(wanted));
      return steps.apply(mode);
    },
  };
}
