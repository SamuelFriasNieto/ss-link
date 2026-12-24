import { defineKey } from './keys';

/**
 * Enseñar más mundo a los lados de la pantalla principal (ADR 0064). La ofrece el motor que sepa hacérselo dibujar a su
 * juego. La imagen del emulador mide lo mismo: sale apretada a lo ancho, y quien la enseña la ensancha.
 */
export interface WideView {
  /**
   * Antes de cada fotograma. `ratio`: qué proporción se quiere (ancho entre alto), o null, la de siempre. Devuelve la
   * que lleva la imagen de ese fotograma, o null si es la de siempre: en un menú o en un combate no hay más que enseñar.
   */
  apply(ratio: number | null): number | null;
}

export const WIDE_VIEW = defineKey<WideView>('core.wide-view');
