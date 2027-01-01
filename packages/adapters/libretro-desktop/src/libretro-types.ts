// Constantes de la API libretro (libretro.h) que usa la app.

export const DEVICE_JOYPAD = 1;
export const DEVICE_ANALOG = 5;
export const DEVICE_POINTER = 6;

export const JOYPAD = {
  B: 0,
  Y: 1,
  SELECT: 2,
  START: 3,
  UP: 4,
  DOWN: 5,
  LEFT: 6,
  RIGHT: 7,
  A: 8,
  X: 9,
  L: 10,
  R: 11,
} as const;

/** Los dos mandos analógicos (`index`) y sus ejes (`id`). */
export const ANALOG = { LEFT: 0, RIGHT: 1, X: 0, Y: 1 } as const;

export const POINTER = { X: 0, Y: 1, PRESSED: 2 } as const;

export const MEMORY_SAVE_RAM = 0;
export const MEMORY_SYSTEM_RAM = 2;

export const ENV = {
  GET_CAN_DUPE: 3,
  /** Un aviso del núcleo para el jugador: `{ const char *msg; unsigned frames; }`. */
  SET_MESSAGE: 6,
  GET_SYSTEM_DIRECTORY: 9,
  SET_PIXEL_FORMAT: 10,
  SET_HW_RENDER: 14,
  GET_VARIABLE: 15,
  SET_VARIABLES: 16,
  GET_SAVE_DIRECTORY: 31,
  /** Dónde tiene el núcleo cada trozo de la memoria de la consola. */
  SET_MEMORY_MAPS: 36,
  /** Experimental: el núcleo pregunta antes de cada fotograma si se quieren su imagen (bit 0) y su sonido (bit 1). */
  GET_AUDIO_VIDEO_ENABLE: 47,
} as const;

/** Bits de la respuesta a `GET_AUDIO_VIDEO_ENABLE`. */
export const AUDIO_VIDEO = {
  VIDEO: 1,
  AUDIO: 2,
} as const;

export const PIXEL_FORMAT = {
  XRGB8888: 1,
  RGB565: 2,
  /**
   * No es de libretro: lo ofrece nuestro núcleo de 3DS (ADR 0073). Como los lienzos de la ventana: R, G, B y A, opaca y sin
   * huecos entre filas. Los datos valen hasta el fotograma siguiente.
   */
  RGBA8888: 0x5353,
} as const;
