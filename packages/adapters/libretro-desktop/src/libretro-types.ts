// Constantes de la API libretro (libretro.h) que usa la app.

export const DEVICE_JOYPAD = 1;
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

export const POINTER = { X: 0, Y: 1, PRESSED: 2 } as const;

export const MEMORY_SAVE_RAM = 0;
export const MEMORY_SYSTEM_RAM = 2;

export const ENV = {
  GET_CAN_DUPE: 3,
  GET_SYSTEM_DIRECTORY: 9,
  SET_PIXEL_FORMAT: 10,
  SET_HW_RENDER: 14,
  GET_VARIABLE: 15,
  SET_VARIABLES: 16,
  GET_SAVE_DIRECTORY: 31,
} as const;

export const PIXEL_FORMAT = { XRGB8888: 1, RGB565: 2 } as const;
