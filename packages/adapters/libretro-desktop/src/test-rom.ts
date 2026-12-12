// Solo para los tests: no se exporta desde index.ts.

/** La ROM más pequeña que arranca: los dos procesadores se quedan dando vueltas en el sitio. */
export function idleRom(): Uint8Array {
  const rom = new Uint8Array(0x20000);
  const view = new DataView(rom.buffer);
  rom.set([...'QUIETA'].map((c) => c.charCodeAt(0)), 0x00);
  rom.set([...'AAAA00'].map((c) => c.charCodeAt(0)), 0x0c);
  const program = (header: number, at: number, loadedAt: number) => {
    [at, loadedAt, loadedAt, 0x200].forEach((v, i) => view.setUint32(header + i * 4, v, true));
    view.setUint32(at, 0xeafffffe, true); // b .
  };
  program(0x20, 0x200, 0x02000000);
  program(0x30, 0x8000, 0x02380000);
  view.setUint32(0x80, rom.length, true);
  view.setUint32(0x84, 0x4000, true);
  return rom;
}

const fromBcd = (v: number) => (v & 0x0f) + (v >> 4) * 10;

/** La fecha y la hora del reloj de la consola, sacadas de un estado de guardado de melonDS DS 1.4.0 (`RTC::DoSavestate`). */
export function consoleClock(state: Uint8Array): { date: number; hour: number; minute: number; seconds: number } {
  const section = Buffer.from(state.buffer, state.byteOffset, state.length).indexOf('RTC.');
  if (section < 0) throw new Error('El estado no tiene la sección del reloj');
  // Cabecera de la sección (16) y registros del puerto (28). Después, los dos de estado, año, mes, día, día de la semana,
  // hora (con la tarde en el bit 6), minuto y segundo.
  const [status, , , , day, , packedHour, ...rest] = state.subarray(section + 44, section + 53);
  const twelveHours = (status & 2) === 0;
  const hour = fromBcd(packedHour & 0x3f) + (twelveHours && packedHour & 0x40 ? 12 : 0);
  const [date, minute, second] = [day, ...rest].map(fromBcd);
  return { date, hour, minute, seconds: hour * 3600 + minute * 60 + second };
}

export const secondsOfDay = (d: Date) => d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds();
