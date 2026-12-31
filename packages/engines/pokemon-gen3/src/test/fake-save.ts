// Una partida de Esmeralda de mentira. Las posiciones van escritas aquí, aparte de las del motor, para no repetir sus errores.
const SECTOR = 0x1000;
/** Lo que se suma de cada sector: los datos del jugador, la partida (cuatro) y las cajas (nueve). */
const SIZES = [0xf2c, 0xf80, 0xf80, 0xf80, 0xf08, ...Array<number>(8).fill(0xf80), 0x7d0];

/** Escribe un guardado entero en una de las dos mitades. `key`: lo que hay en 0xAC (en Esmeralda, una clave al azar). */
export function writeSlot(flash: Uint8Array, slot: 0 | 1, { key = 0x5a17_9c3e, count = 3 } = {}): void {
  const dv = new DataView(flash.buffer);
  SIZES.forEach((size, id) => {
    // El juego va rotando los sectores: el 0 no está siempre al principio.
    const at = (slot * 14 + ((id + count) % 14)) * SECTOR;
    for (let i = 0; i < size; i++) flash[at + i] = (id * 7 + i) & 0xff;
    if (id === 0) dv.setUint32(at + 0xac, key, true);
    let sum = 0;
    for (let i = 0; i < size; i += 4) sum = (sum + dv.getUint32(at + i, true)) >>> 0;
    dv.setUint16(at + 0xff4, id, true);
    dv.setUint16(at + 0xff6, ((sum >>> 16) + sum) & 0xffff, true);
    dv.setUint32(at + 0xff8, 0x08012025, true);
    dv.setUint32(at + 0xffc, count, true);
  });
}

export const emptyFlash = () => new Uint8Array(0x20000).fill(0xff);
