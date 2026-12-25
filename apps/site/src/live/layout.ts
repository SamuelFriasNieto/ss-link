// Dónde va cada ventana. Las dos bajan con quien lee: salen de la portada, viajan al primer capítulo, se reordenan en cada uno
// y vuelven a salir en el cierre. Todo se calcula de lo desplazada que está la página, sin guardar nada.
import { clamp, mix } from './math';
import { CHAPTERS, SCREEN, type Chapter, type Side } from './scenes';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Lo que ocupa el marco de una ventana: su título arriba y el borde alrededor de la pantalla. */
export interface Frame {
  caption: number;
  pad: number;
}

/** A la izquierda (0) o a la derecha (1), arriba (0) o abajo (1), qué parte del ancho ocupa y la proporción de lo que enseña. */
type Spot = readonly [x: number, y: number, width: number, ratio: number];

const TOP = SCREEN.width / SCREEN.height;
const BOTH = SCREEN.width / (2 * SCREEN.height);
/** La ficha de entrenador, sin la franja vacía de abajo. */
const CARD = SCREEN.width / 158;

const WIDE: Record<Chapter, Record<Side, Spot>> = {
  map: { leo: [0, 0, 0.6, TOP], ana: [1, 1, 0.6, TOP] },
  challenge: { leo: [0, 0, 0.6, TOP], ana: [1, 1, 0.6, TOP] },
  battle: { leo: [0, 0, 0.475, BOTH], ana: [1, 1, 0.475, BOTH] },
  medal: { ana: [0, 0, 0.6, TOP], leo: [1, 1, 0.56, CARD] },
};
const NARROW: Record<Chapter, Record<Side, Spot>> = {
  map: { leo: [0, 0, 0.84, TOP], ana: [1, 1, 0.84, TOP] },
  challenge: { leo: [0, 0, 0.84, TOP], ana: [1, 1, 0.84, TOP] },
  battle: { leo: [0, 0.14, 0.485, BOTH], ana: [1, 0.86, 0.485, BOTH] },
  medal: { ana: [0, 0, 0.84, TOP], leo: [1, 1, 0.84, CARD] },
};

/** En el móvil, la portada enseña cada pantalla sin sus bordes: lo que sube la imagen, en partes de su ancho (igual en style.css). */
export const HERO_CROP: Record<Side, number> = { leo: -0.09, ana: -0.035 };

/** El sitio de las dos ventanas en un capítulo, dentro de la mesa. */
export function placeWindows(chapter: Chapter, board: { w: number; h: number }, frame: Frame, narrow: boolean): Record<Side, Rect> {
  const place = (side: Side): Rect => {
    const [x, y, width, ratio] = (narrow ? NARROW : WIDE)[chapter][side];
    // En el móvil van una encima de otra: un tope, para que la de delante no tape lo que importa de la de detrás.
    const most = narrow && ratio !== BOTH ? (board.h - 73) / (chapter === 'medal' ? 1.36 : 1.22) + 10 : board.w;
    const w = Math.min(board.w * width, most);
    const h = (w - 2 * frame.pad) / ratio + frame.caption + frame.pad;
    return { x: x * (board.w - w), y: y * (board.h - h), w, h };
  };
  return { leo: place('leo'), ana: place('ana') };
}

/** Una ventana de camino entre la portada y el primer capítulo. Sube al ritmo de la página; lo demás, con suavidad. */
export function flightRect(from: Rect, to: Rect, flight: number): Rect {
  const soft = flight * flight * (3 - 2 * flight);
  return { x: mix(from.x, to.x, soft), y: mix(from.y, to.y, flight), w: mix(from.w, to.w, soft), h: mix(from.h, to.h, soft) };
}

/**
 * La franja dorada hace de telón: por encima se ve la portada y por debajo, el primer capítulo. A qué altura pasa (`strip`, en
 * la página), en píxeles de la consola. `shift`: lo que va recortada la imagen por arriba.
 */
export function curtain(strip: number, r: Rect, frame: Frame, shift = 0): number {
  return ((strip - r.y - frame.caption - shift) / (r.w - 2 * frame.pad)) * SCREEN.width;
}

/** Lo que hay que medir de la página en cada fotograma. Los `top`, respecto a lo que se ve. */
export interface ScrollInput {
  viewport: number;
  bar: number;
  /** El par de ventanas de la portada. `start`: su `top` con la página sin desplazar. */
  pair: { top: number; height: number; start: number };
  story: { top: number; height: number };
  /** El `top` del cierre. */
  closing: number;
}

/** Dónde están las ventanas: en la portada, de camino, en la mesa de los capítulos o en el cierre. */
export type Place = 'hero' | 'flight' | 'board' | 'closing';

export interface ScrollState {
  place: Place;
  /** De 0 (la portada) a 1 (el primer capítulo). */
  flight: number;
  /** De 0 a 1, lo que se lleva de la historia. */
  progress: number;
  chapter: Chapter;
  /** ¿Se ha pasado ya la historia entera? */
  past: boolean;
}

/** A cuántos píxeles de la historia se da el viaje por terminado: un enlace o el foco no siempre la dejan justo en su sitio. */
const ARRIVED = 3;

export function readScroll({ viewport, bar, pair, story, closing }: ScrollInput): ScrollState {
  // Aquí las ventanas dejan de subir con la página y empiezan a viajar: centradas o, si no caben, justo bajo la barra.
  const stop = Math.max(bar + 6, Math.min((viewport - pair.height) / 2, pair.start));
  const flight = story.top < ARRIVED ? 1 : clamp((stop - pair.top) / (stop + story.top - pair.top));
  const progress = clamp(-story.top / (story.height - viewport));
  const chapter = CHAPTERS[Math.min(CHAPTERS.length - 1, Math.floor(progress * CHAPTERS.length))];
  const past = story.top + story.height < 0;
  const place = past && closing < viewport * 1.5 ? 'closing' : flight <= 0 ? 'hero' : flight < 1 ? 'flight' : 'board';
  return { place, flight, progress, chapter, past };
}
