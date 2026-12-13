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

/** En la ROM de la captura, el test deja aquí el color de fondo (BGR555) que quiere que se capture… */
export const CAPTURE_COLOR_AT = 0x02100010;
/** …y el ARM9 deja aquí el primer píxel de lo capturado (con el bit 15 puesto). */
export const CAPTURED_AT = 0x02100000;

/**
 * Una ROM que usa la captura de pantalla de la DS en cada fotograma: el ARM9 pinta el fondo de la pantalla A con el color
 * de `CAPTURE_COLOR_AT`, pide una captura al banco A de la VRAM y copia su primer píxel a `CAPTURED_AT`. La captura la
 * hace el motor 2D al dibujar cada línea, así que dice si un núcleo sigue capturando cuando no dibuja (ADR 0032).
 */
export function captureRom(): Uint8Array {
  const rom = idleRom();
  const view = new DataView(rom.buffer);
  const code: number[] = [];
  const pool: number[] = [];
  const literals: { at: number; value: number }[] = [];
  const ldr = (rd: number, value: number) => {
    literals.push({ at: code.length, value });
    code.push(0xe59f0000 | (rd << 12)); // ldr rd, [pc, #…]: el desplazamiento se pone al final
  };
  const op = (base: number, rd: number, rn: number) => code.push(base | (rn << 16) | (rd << 12));
  const [STR, LDR, STRH, LDRH, STRB] = [0xe5800000, 0xe5900000, 0xe1c000b0, 0xe1d000b0, 0xe5c00000];

  ldr(0, 0x04000304); ldr(1, 0x820f); op(STRH, 1, 0); //  POWCNT1: pantallas, 2D A y B, 3D
  ldr(0, 0x04000240); ldr(1, 0x80); op(STRB, 1, 0); //   VRAMCNT_A: banco A activo, para la CPU (LCDC)
  ldr(0, 0x04000000); ldr(1, 0x10000); op(STR, 1, 0); // DISPCNT A: modo gráfico, sin fondos: solo el color de fondo
  const loop = code.length;
  ldr(0, 0x05000000); ldr(2, CAPTURE_COLOR_AT); op(LDRH, 1, 2); op(STRH, 1, 0); // color de fondo = el del test
  ldr(0, 0x04000064); ldr(1, 0x80000000); op(STR, 1, 0); //                       DISPCAPCNT: capturar al banco A
  ldr(0, 0x06800000); op(LDR, 1, 0); ldr(2, CAPTURED_AT); op(STR, 1, 2); //      copiar lo capturado a la RAM
  code.push(0xea000000 | (((loop - code.length - 2) & 0xffffff) >>> 0)); //       b loop

  for (const { at, value } of literals) {
    let slot = pool.indexOf(value);
    if (slot < 0) slot = pool.push(value) - 1;
    const literalAt = (code.length + slot) * 4;
    code[at] = (code[at] | (literalAt - (at * 4 + 8))) >>> 0;
  }
  [...code, ...pool].forEach((word, i) => view.setUint32(0x200 + i * 4, word >>> 0, true));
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
