// Lo que la ventana sabe de la pantalla en la que está, con las mismas preguntas que hace el CSS.
import { useSyncExternalStore } from 'react';

/** Se toca con el dedo: el puntero principal no es un ratón. */
export const FINGERS = '(pointer: coarse)';
/** Un móvil en vertical: los iconos van arriba, y el juego, debajo a todo el ancho. */
export const NARROW = '(max-width: 560px)';
/** Un móvil en horizontal: todo el alto es para el juego. */
export const SHORT = '(min-width: 561px) and (max-height: 480px)';

/** Si se cumple ahora. Cambia, por ejemplo, al girar el móvil. */
export function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (changed) => {
      const media = window.matchMedia?.(query); // jsdom no lo tiene
      media?.addEventListener('change', changed);
      return () => media?.removeEventListener('change', changed);
    },
    () => window.matchMedia?.(query).matches ?? false,
  );
}
