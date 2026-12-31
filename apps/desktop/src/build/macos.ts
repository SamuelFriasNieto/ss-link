// Qué se firma en el paquete de macOS y en qué orden, y qué no puede decir (ADR 0081). Lo carga scripts/installer-macos.mjs con
// Node: no puede importar nada.

/** Con qué empieza un binario de macOS: el de un procesador y el que vale para varios. */
const MAGIC = ['cffaedfe', 'cafebabe'];

/** ¿Es código de macOS? Se mira por dentro: los ejecutables que trae Electron no llevan extensión. */
export const isMachO = (bytes: Uint8Array): boolean => MAGIC.includes(Array.from(bytes.subarray(0, 4), (b) => b.toString(16).padStart(2, '0')).join(''));

/**
 * De dentro hacia fuera, que es lo mismo que de más a menos hondo: la firma de un paquete sella lo que lleva dentro, y firmar
 * luego algo de dentro la rompería. El ejecutable de un paquete lo firma entero, así que con el de la app se acaba.
 * `real` da la ruta sin enlaces, la única que cuenta: por los de un framework se llega otra vez a lo mismo, y menos hondo.
 */
export const insideOut = (paths: readonly string[], real: (path: string) => string): string[] =>
  paths.filter((path) => real(path) === path).toSorted((a, b) => b.split('/').length - a.split('/').length);

/**
 * ¿Dice este archivo quién lo ha compilado? Puede llevar escrita la carpeta donde se hizo: la de la persona, con su nombre, o la
 * temporal de su cuenta (`/var/folders/xx/…`), que es el identificador de la cuenta en otra base y no cambia nunca.
 */
export const tellsWhoBuiltIt = (bytes: Buffer, home: string): boolean => [home, '/var/folders/'].some((path) => bytes.includes(path));
