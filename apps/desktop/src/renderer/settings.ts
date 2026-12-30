// Lo que el jugador elige en las opciones y en la ventana Ajustes. Se recuerda entre sesiones, para todos los juegos.
import { DAY_TIMES, RESOLUTIONS, SPEEDS, STATE_SLOTS, WIDE_RATIOS, type DayTime, type WideRatio } from '../engine/protocol';
import { isFilter, type ImageFilter } from './image-filter';
import { SIZE, SPLIT, type Arrangement } from './screen-layout';
import { THEMES, type ThemeId } from './themes';
import { TOUCH_PAD_MODES, type TouchPadMode } from './touch-pad';

export interface Settings extends Arrangement {
  speed: number;
  /** De 0 a 100. */
  volume: number;
  muted: boolean;
  /** El sonido se queda a 1× aunque el juego vaya a otra velocidad. */
  normalSound: boolean;
  /** Cuánto del hueco ocupan las pantallas, de 50 a 100. */
  size: number;
  /** El hueco de estados de guardado elegido, de 1 a 4 (ADR 0025). */
  stateSlot: number;
  /** La franja del día en la que se queda el juego; null: sigue a la hora del PC (ADR 0026). */
  timeOfDay: DayTime | null;
  /** La panorámica (ADR 0064); null: la imagen de siempre. */
  wide: WideRatio | null;
  /** Cuántas veces la resolución de la consola; vale desde el próximo juego que se abra (ADR 0070). */
  resolution: number;
  /** El filtro de imagen; null: los píxeles tal cual. */
  filter: ImageFilter | null;
  /** La columna de la derecha (sala, amigos, equipo, chat) a la vista; escondida, el juego ocupa su hueco. */
  column: boolean;
  theme: ThemeId;
  /** Cuándo salen los botones en pantalla. */
  touchPad: TouchPadMode;
  /** Los paneles de la columna y lo de «Dónde estás» que no se quieren ver. */
  hiddenPanels: readonly string[];
}

export const DEFAULTS: Settings = {
  speed: 1,
  volume: 100,
  muted: false,
  normalSound: true,
  size: 100,
  direction: 'stacked',
  split: 50,
  swapped: false,
  stateSlot: 1,
  timeOfDay: null,
  wide: null,
  resolution: 1,
  filter: null,
  column: true,
  theme: 'night',
  touchPad: 'auto',
  hiddenPanels: [],
};

const KEY = 'sslink.player';
const isFlag = (v: unknown) => typeof v === 'boolean';
const isNames = (v: unknown) => Array.isArray(v) && v.every((x) => typeof x === 'string');
const within = (min: number, max: number) => (v: unknown) => typeof v === 'number' && v >= min && v <= max;

const valid: Record<keyof Settings, (v: unknown) => boolean> = {
  speed: (v) => SPEEDS.includes(v as number),
  volume: within(0, 100),
  muted: isFlag,
  normalSound: isFlag,
  size: within(SIZE.min, SIZE.max),
  direction: (v) => v === 'stacked' || v === 'side',
  split: within(SPLIT.min, SPLIT.max),
  swapped: isFlag,
  stateSlot: (v) => Number.isInteger(v) && within(1, STATE_SLOTS)(v),
  timeOfDay: (v) => v === null || (typeof v === 'string' && Object.hasOwn(DAY_TIMES, v)),
  wide: (v) => v === null || (typeof v === 'string' && Object.hasOwn(WIDE_RATIOS, v)),
  resolution: (v) => RESOLUTIONS.includes(v as number),
  filter: (v) => v === null || isFilter(v),
  column: isFlag,
  theme: (v) => THEMES.some((id) => id === v),
  touchPad: (v) => TOUCH_PAD_MODES.some((mode) => mode === v),
  hiddenPanels: isNames,
};

/** Los ajustes guardados. Cada valor que no se entienda vuelve al de fábrica, sin afectar a los demás. */
export function loadSettings(store: Pick<Storage, 'getItem'>): Settings {
  let saved: Record<string, unknown> = {};
  try {
    saved = Object(JSON.parse(store.getItem(KEY) ?? '{}'));
  } catch {
    // nada guardado que se pueda leer
  }
  const ok = (Object.keys(valid) as (keyof Settings)[]).filter((k) => valid[k](saved[k]));
  return { ...DEFAULTS, ...Object.fromEntries(ok.map((k) => [k, saved[k]])) };
}

export function saveSettings(store: Pick<Storage, 'setItem'>, settings: Settings): void {
  try {
    store.setItem(KEY, JSON.stringify(settings));
  } catch (err) {
    console.error('No se pudieron guardar los ajustes:', err);
  }
}
