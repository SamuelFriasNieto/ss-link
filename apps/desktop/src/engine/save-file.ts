// El archivo de una partida que trae o se lleva el jugador (ADR 0081).

/** Lo que DeSmuME añade detrás de la partida en sus `.dsv`: una frase, seis números y esta marca. */
const DSV_FOOTER = 122;
const DSV_MARK = '|-DESMUME SAVE-|';
/** Las memorias de guardado van de 512 en 512 bytes. En GBA hay emuladores que añaden 16 con la hora (`mgba-save.ts`). */
const BLOCK = 512;
const CLOCK = 16;

/** La partida tal como la usa el emulador: sin lo que DeSmuME añade detrás. */
export function rawSave(file: Uint8Array): Uint8Array {
  const mark = String.fromCharCode(...file.subarray(-DSV_MARK.length));
  return mark === DSV_MARK && file.length > DSV_FOOTER ? file.slice(0, -DSV_FOOTER) : file;
}

const withoutClock = (size: number) => (size % BLOCK === CLOCK ? size - CLOCK : size);

/** ¿Ocupan lo mismo, lleven o no la hora detrás? */
export const sameSize = (a: Uint8Array, b: Uint8Array): boolean => withoutClock(a.length) === withoutClock(b.length);

/** El nombre de la copia de antes de importar: una por importación, para no perder nunca la primera. */
export function importBackupKey(key: string, at: Date): string {
  const two = (n: number) => String(n).padStart(2, '0');
  const day = [at.getFullYear(), two(at.getMonth() + 1), two(at.getDate())].join('-');
  return `${key}.antes-de-importar-${day}_${[at.getHours(), at.getMinutes(), at.getSeconds()].map(two).join('-')}.bak`;
}
