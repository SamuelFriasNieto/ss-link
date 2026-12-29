// Los colores y las letras de los vídeos: los del tema «night» de la web (apps/site/src/style.css).
import '@fontsource-variable/figtree';
import '@fontsource/geist-pixel';

export const FPS = 60;
export const WIDTH = 1080;
export const HEIGHT = 1920;

export const color = { page: '#0a0f16', panel: '#192331', ink: '#f3f6fb', soft: '#8d9db2', gold: '#f0c25a', silver: '#a9c3f5' } as const;
export const font = { text: '"Figtree Variable", sans-serif', pixel: '"Geist Pixel", monospace' } as const;

/** Quién es quién, siempre igual: Leo en dorado y Ana en azul. */
export const player = { Leo: color.gold, Ana: color.silver } as const;
export type Player = keyof typeof player;
