// Los eventos de un mapa (`a/1/2/5`): sus carteles y sus personajes, con el guion de cada uno.

export interface MapEvent {
  /** El guion que le toca. Los del mapa van del 1 en adelante; desde el 7000, los comunes. */
  script: number;
  /** Su casilla, en las coordenadas de `POSITION`; null si va sobre raíles, que cuentan de otra manera. */
  at: { x: number; y: number } | null;
}
export interface Person extends MapEvent {
  /** La marca que lo esconde. */
  flag: number;
}
export interface MapEvents {
  signs: MapEvent[];
  people: Person[];
}

/** Tras el tamaño, cuántos hay de cada cosa y todos los carteles, y detrás todos los personajes. */
const COUNTS = 4;
const FIRST = 8;
const SIGN = { size: 0x14, script: 0x00, rail: 0x06, x: 0x08, z: 0x0c };
const PERSON = { size: 0x24, flag: 0x08, script: 0x0a, rail: 0x1a, x: 0x1c, z: 0x1e };

/** Null si el archivo no llega para lo que dice que tiene. */
export function parseEvents(file: Uint8Array): MapEvents | null {
  if (file.length < FIRST) return null;
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  const u16 = (at: number) => view.getUint16(at, true);
  const [signs, people] = [file[COUNTS], file[COUNTS + 1]];
  const second = FIRST + signs * SIGN.size;
  if (second + people * PERSON.size > file.length) return null;
  return {
    signs: Array.from({ length: signs }, (_, i) => {
      const at = FIRST + i * SIGN.size;
      return { script: u16(at + SIGN.script), at: u16(at + SIGN.rail) ? null : { x: view.getInt32(at + SIGN.x, true), y: view.getInt32(at + SIGN.z, true) } };
    }),
    people: Array.from({ length: people }, (_, i) => {
      const at = second + i * PERSON.size;
      return {
        script: u16(at + PERSON.script),
        flag: u16(at + PERSON.flag),
        at: u16(at + PERSON.rail) ? null : { x: u16(at + PERSON.x), y: u16(at + PERSON.z) },
      };
    }),
  };
}
