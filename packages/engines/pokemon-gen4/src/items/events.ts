// El archivo de eventos de un mapa (`zone_event` de pret): los carteles y demás sitios que se miran, y los personajes, que
// también son las Poké Balls del suelo. Es igual en toda la generación.
const SIGN = { size: 20, script: 0, x: 4, y: 8 };
const PERSON = { size: 32, flag: 8, script: 10, x: 24, y: 26 };

export interface MapEvent {
  script: number;
  x: number;
  y: number;
}
export interface MapPerson extends MapEvent {
  /** Con esta marca puesta no sale en el mapa. */
  flag: number;
}

/** Null si el archivo no cuadra. */
export function parseEvents(file: Uint8Array): { signs: MapEvent[]; people: MapPerson[] } | null {
  const dv = new DataView(file.buffer, file.byteOffset, file.length);
  let at = 0;
  const list = <T>(size: number, read: (at: number) => T): T[] | null => {
    if (at + 4 > file.length) return null;
    const start = at + 4;
    const count = dv.getUint32(at, true);
    if (start + count * size > file.length) return null;
    at = start + count * size;
    return Array.from({ length: count }, (_, i) => read(start + i * size));
  };
  const signs = list(SIGN.size, (p) => ({ script: dv.getUint16(p + SIGN.script, true), x: dv.getInt32(p + SIGN.x, true), y: dv.getInt32(p + SIGN.y, true) }));
  const people =
    signs &&
    list(PERSON.size, (p) => ({
      script: dv.getUint16(p + PERSON.script, true),
      flag: dv.getUint16(p + PERSON.flag, true),
      x: dv.getUint16(p + PERSON.x, true),
      y: dv.getUint16(p + PERSON.y, true),
    }));
  return people && { signs, people };
}
