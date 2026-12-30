// Solo para los tests: no se exporta desde index.ts.

/** La ROM más pequeña que arranca: los dos procesadores se quedan dando vueltas en el sitio. */
export function idleRom(): Uint8Array {
  const rom = new Uint8Array(0x20000);
  const view = new DataView(rom.buffer);
  rom.set(
    [...'QUIETA'].map((c) => c.charCodeAt(0)),
    0x00,
  );
  rom.set(
    [...'AAAA00'].map((c) => c.charCodeAt(0)),
    0x0c,
  );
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

/** En las ROMs de abajo, el test deja aquí el color (BGR555) con el que quiere que se pinte… */
export const CAPTURE_COLOR_AT = 0x02100010;
/** …y en la de la captura, el ARM9 deja aquí el primer píxel de lo capturado (con el bit 15 puesto). */
export const CAPTURED_AT = 0x02100000;

const [STR, LDR, STRH, LDRH, STRB] = [0xe5800000, 0xe5900000, 0xe1c000b0, 0xe1d000b0, 0xe5c00000];

/** Un ensamblador mínimo de ARM para el programa del ARM9 de `idleRom`: `ldr` de constantes, cargas y guardados, saltos. */
function arm9Rom(
  write: (a: {
    ldr: (rd: number, value: number) => void;
    op: (base: number, rd: number, rn: number) => void;
    here: () => number;
    raw: (word: number) => void;
    branch: (to: number, cond?: number) => void;
  }) => void,
): Uint8Array {
  const rom = idleRom();
  const view = new DataView(rom.buffer);
  const code: number[] = [];
  const pool: number[] = [];
  const literals: { at: number; value: number }[] = [];
  write({
    ldr: (rd, value) => {
      literals.push({ at: code.length, value });
      code.push(0xe59f0000 | (rd << 12)); // ldr rd, [pc, #…]: el desplazamiento se pone al final
    },
    op: (base, rd, rn) => code.push(base | (rn << 16) | (rd << 12)),
    here: () => code.length,
    raw: (word) => code.push(word),
    branch: (to, cond = 0xe) => code.push(((cond << 28) | 0x0a000000 | ((to - code.length - 2) & 0xffffff)) >>> 0),
  });
  for (const { at, value } of literals) {
    let slot = pool.indexOf(value);
    if (slot < 0) slot = pool.push(value) - 1;
    const literalAt = (code.length + slot) * 4;
    code[at] = (code[at] | (literalAt - (at * 4 + 8))) >>> 0;
  }
  if ((code.length + pool.length) * 4 > 0x200) throw new Error('El programa no cabe en la ROM de prueba');
  [...code, ...pool].forEach((word, i) => view.setUint32(0x200 + i * 4, word >>> 0, true));
  return rom;
}

/**
 * Una ROM que usa la captura de pantalla de la DS en cada fotograma: el ARM9 pinta el fondo de la pantalla A con el color
 * de `CAPTURE_COLOR_AT`, pide una captura al banco A de la VRAM y copia su primer píxel a `CAPTURED_AT`. La captura la
 * hace el motor 2D al dibujar cada línea, así que dice si un núcleo sigue capturando cuando no dibuja (ADR 0032).
 */
export function captureRom(): Uint8Array {
  return backdropRom({ capture: true });
}

/**
 * Una ROM que pinta el fondo de la pantalla A, sin nada encima, con el color de `CAPTURE_COLOR_AT` (se lee en cada vuelta
 * del bucle). Con `capture`, además captura en cada fotograma (ver `captureRom`).
 */
export function backdropRom({ capture }: { capture: boolean }): Uint8Array {
  return arm9Rom(({ ldr, op, here, branch }) => {
    ldr(0, 0x04000304);
    ldr(1, 0x820f);
    op(STRH, 1, 0); //  POWCNT1: pantallas, 2D A y B, 3D; la A arriba
    ldr(0, 0x04000240);
    ldr(1, 0x80);
    op(STRB, 1, 0); //   VRAMCNT_A: banco A activo, para la CPU (LCDC)
    ldr(0, 0x04000000);
    ldr(1, 0x10000);
    op(STR, 1, 0); // DISPCNT A: modo gráfico, sin fondos: solo el color de fondo
    const loop = here();
    ldr(0, 0x05000000);
    ldr(2, CAPTURE_COLOR_AT);
    op(LDRH, 1, 2);
    op(STRH, 1, 0); // color de fondo = el del test
    if (capture) {
      ldr(0, 0x04000064);
      ldr(1, 0x80000000);
      op(STR, 1, 0); //                     DISPCAPCNT: capturar al banco A
      ldr(0, 0x06800000);
      op(LDR, 1, 0);
      ldr(2, CAPTURED_AT);
      op(STR, 1, 2); //    copiar lo capturado a la RAM
    }
    branch(loop);
  });
}

/** Cuadrados que tapan la pantalla en cada fotograma de `polygonsRom`: los justos para que dibujarlos lleve un rato. */
export const POLYGONS = 200;

/**
 * Una ROM que pinta con el 3D la pantalla A entera, en cada fotograma, con `POLYGONS` cuadrados del color de
 * `CAPTURE_COLOR_AT`, sobre fondo negro. melonDS dibuja el 3D en otro hilo y el 2D recoge cada línea cuando la compone:
 * dice si un núcleo sigue esperando a ese hilo después de fotogramas sin dibujar (ADR 0032).
 */
export function polygonsRom(polygons = POLYGONS): Uint8Array {
  return arm9Rom(({ ldr, op, here, raw, branch }) => {
    const store = (address: number, value: number) => {
      ldr(0, address);
      ldr(1, value);
      op(STR, 1, 0);
    };
    ldr(0, 0x04000304);
    ldr(1, 0x820f);
    op(STRH, 1, 0); // POWCNT1: pantallas, 2D A y B, 3D; la A arriba
    store(0x04000000, 0x10108); //                         DISPCNT A: modo gráfico, BG0 visible y hecho con el 3D
    store(0x04000350, 0x001f0000); //                       color de borrado: negro, opaco
    store(0x04000354, 0x7fff); //                           profundidad de borrado: la más lejana
    store(0x04000580, 0xbfff0000); //                       viewport: la pantalla entera
    store(0x04000440, 0);
    store(0x04000454, 0); //          proyección: identidad
    store(0x04000440, 2);
    store(0x04000454, 0); //          posición y vector: identidad
    const frame = here();
    ldr(3, polygons);
    const polygon = here();
    store(0x040004a4, 0x001f00c0); //                       POLYGON_ATTR: opaco, las dos caras
    store(0x04000500, 1); //                                BEGIN_VTXS: cuadrados
    ldr(0, 0x04000480);
    ldr(2, CAPTURE_COLOR_AT);
    op(LDRH, 1, 2);
    op(STR, 1, 0); // COLOR: el del test
    for (const xy of [0xf000f000, 0xf0001000, 0x10001000, 0x1000f000]) {
      store(0x0400048c, xy); //                             VTX_16: x e y…
      store(0x0400048c, 0); //                              …y z
    }
    store(0x04000504, 0); //                                END_VTXS
    raw(0xe2533001); //                                     subs r3, r3, #1
    branch(polygon, 0x1); //                                bne
    store(0x04000540, 0); //                                SWAP_BUFFERS: se dibuja en el fotograma siguiente
    branch(frame);
  });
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

/** Donde la ROM de prueba tiene el `mov r3, #1` de su bucle. */
export const LOOP_AT = 0x0800_0120;
/** Donde deja lo último que ha leído del reloj del cartucho: un byte por cada bit. */
export const LOOP_CLOCK_AT = 0x0200_0010;

export const armWords = (...list: number[]) => new Uint8Array(Uint32Array.from(list).buffer);
/** mov r3, #value */
export const armMov = (value: number) => armWords(0xe3a03000 | value);

/**
 * Copia una función a la RAM y da vueltas: cada vez, la ROM deja un 1 en EWRAM, y la función, otro en la palabra de al
 * lado. Después lee el reloj del cartucho, como los juegos. mGBA solo lo pone en los que sabe que lo llevan: por eso dice
 * ser Esmeralda.
 */
export function loopRom(): Uint8Array {
  const rom = new Uint8Array(0x400);
  rom.set(armWords(0xea00003e)); // b 0x08000100, tras la cabecera y los registros del reloj
  rom.set(Buffer.from('BPEE'), 0xac);
  rom[0xb2] = 0x96;
  rom.set(
    armWords(
      0xe3a00402, // mov r0, #0x02000000
      0xe3a01403, // mov r1, #0x03000000
      0xe59f2024,
      0xe5812000, // la función, palabra a palabra: ldr r2, […]; str r2, [r1, …]
      0xe59f2020,
      0xe5812004,
      0xe59f201c,
      0xe5812008,
      0xe3a03001, // 120: mov r3, #1
      0xe5803000, //      str r3, [r0]
      0xe1a0e00f, //      mov lr, pc
      0xe1a0f001, //      mov pc, r1
      0xea000002, //      b 140
      0xe3a03001,
      0xe5803004,
      0xe1a0f00e, // la función: mov r3, #1; str r3, [r0, #4]; mov pc, lr
      0xe3a04408,
      0xe28440c4, // 140: r4 = 0x080000C4, las patillas del cartucho: 1, el pulso; 2, el dato; 4, la selección
      0xe3a05001,
      0xe1c450b4, // se pueden leer
      0xe3a05007,
      0xe1c450b2, // las tres, de salida
      0xe3a05001,
      0xe1c450b0, // sin seleccionar
      0xe3a05005,
      0xe1c450b0, // seleccionado
      0xe3a060a6,
      0xe3a07008, // la orden de leer fecha y hora, 0xA6: ocho bits, el menor primero
      0xe2065001,
      0xe1a05085,
      0xe3855004,
      0xe1c450b0, // 170: el bit, con el pulso bajo
      0xe3855001,
      0xe1c450b0, //                           y con el pulso alto
      0xe1a060a6,
      0xe2577001,
      0x1afffff6, //               el siguiente; bne 170
      0xe3a05005,
      0xe1c450b2, // el dato pasa a ser de entrada
      0xe2808010,
      0xe3a07038, // r8 = LOOP_CLOCK_AT; 56 bits
      0xe3a05004,
      0xe1c450b0,
      0xe3a05005,
      0xe1c450b0, // 1A4: un pulso
      0xe1d450b0,
      0xe1a050a5,
      0xe2055001,
      0xe4c85001, //      strb del bit, [r8], #1
      0xe2577001,
      0x1afffff5, //                              bne 1A4
      0xeaffffd3, // b 120
    ),
    0x100,
  );
  return rom;
}

/** Una ROM de GBA que deja un 0x5A en la memoria de guardado del cartucho, como un juego al guardar, y se queda quieta. */
export function savingRom(): Uint8Array {
  const rom = new Uint8Array(0x400);
  rom.set(armWords(0xea00003e)); // b 0x08000100
  rom.set(Buffer.from('AAAA'), 0xac);
  rom[0xb2] = 0x96;
  rom.set(
    armWords(
      0xe3a0040e, // mov r0, #0x0e000000
      0xe3a0105a, // mov r1, #0x5a
      0xe5c01000, // strb r1, [r0]
      0xeafffffe, // b .
    ),
    0x100,
  );
  return rom;
}
