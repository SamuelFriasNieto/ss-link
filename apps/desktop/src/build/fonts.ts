// La letra de la ventana, incluida en la app: así se ve igual en todos los equipos y no se pide nada a internet. La copia
// build.mjs, que carga este archivo con Node: no puede importar nada. style.css la declara con los mismos archivos.

export const FONT_PACKAGE = '@fontsource/m-plus-rounded-1c';

/** Solo el alfabeto latino, en los dos grosores que se usan: otras letras de un nombre salen con la del sistema. */
export const FONTS = ['m-plus-rounded-1c-latin-500-normal.woff2', 'm-plus-rounded-1c-latin-800-normal.woff2'] as const;
