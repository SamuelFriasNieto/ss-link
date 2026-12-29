// El fallo de X e Y 1.0 en las calles de Ciudad Luminalia (#445): en algunos puntos, si se guarda ahí, al continuar el juego
// se queda atascado casi siempre. La partida está bien: basta con cambiar el sitio desde el que se sigue.
import type { SaveRepair } from '@ss-link/core';
import { saveFile, streets } from './game';
import type { Where } from './readers';
import { hasBlocks, sealBlock } from './save-file';

/** De cada 30 fotogramas, el que nadie más usa para leer (`apps/desktop/CLAUDE.md`). */
const LOOK_EVERY = 30;
const LOOK_AT = 26;
/** Las miradas seguidas para darlo por atascado: unos 10 s de juego. Una carga normal tarda 1 o 2. */
const LOOKS = 20;

/** Mira si el juego se ha atascado. `look` se llama en cada fotograma del juego. */
export function stuckWatch(where: () => Where) {
  let [lost, played] = [0, false];
  return {
    stuck: () => lost >= LOOKS,
    look(frame: number): void {
      if (frame % LOOK_EVERY !== LOOK_AT) return;
      const now = where();
      if (now === 'title') played = false;
      else if (now && now !== 'lost') played = true;
      // Solo pasa al cargar la partida: con el jugador ya puesto una vez, es otra cosa (una puerta, un combate).
      lost = now === 'lost' && !played ? lost + 1 : 0;
    },
  };
}

/** Una copia de la partida que sigue dentro de un edificio de la misma calle, o null si no es una guardada en una calle. */
export const repairSave: SaveRepair['repair'] = (save) => {
  const { place, characters } = saveFile;
  if (!hasBlocks(save, [place, characters])) return null;
  const fixed = Uint8Array.from(save); // el `slice` de un Buffer de Node no copia
  const v = new DataView(fixed.buffer);
  const inside = streets[v.getUint16(place.at + place.copies[0].map, true)];
  if (!inside) return null;

  for (const { map, facing, spot } of place.copies) {
    v.setUint16(place.at + map, inside.map, true);
    v.setUint16(place.at + facing, 0, true);
    // Primero, si va sobre raíles; después, X, altura y Z, hacia dónde mira (al fondo) y lo que quede de los raíles.
    [0, inside.x, place.floor, inside.z, 0, 0, 0, 1, 0, 1, 0].forEach((n, i) => v.setFloat32(place.at + spot + i * 4, n, true));
  }
  fixed[place.at + place.movement] = 1; // andando con libertad
  fixed.fill(0, characters.at, characters.at + characters.size); // los de la calle. Los del edificio salen al volver a entrar
  for (const block of [place, characters]) sealBlock(fixed, block);
  return fixed;
};
