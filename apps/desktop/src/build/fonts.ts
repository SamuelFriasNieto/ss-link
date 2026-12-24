// La letra de la ventana, incluida en la app: así se ve igual en todos los equipos y no se pide nada a internet. La copia
// build.mjs, que carga este archivo con Node: no puede importar nada. style.css la declara con los mismos archivos.

export const FONT_PACKAGE = '@fontsource-variable/figtree';

/** Solo el alfabeto latino, en un solo archivo con todos los grosores: otras letras de un nombre salen con la del sistema. */
export const FONTS = ['figtree-latin-wght-normal.woff2'] as const;
