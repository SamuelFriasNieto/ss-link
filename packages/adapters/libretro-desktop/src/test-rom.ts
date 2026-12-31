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
interface Arm9 {
  ldr: (rd: number, value: number) => void;
  op: (base: number, rd: number, rn: number) => void;
  here: () => number;
  raw: (word: number) => void;
  branch: (to: number, cond?: number) => void;
}

function arm9Rom(write: (a: Arm9) => void): Uint8Array {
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
  const program = [...code, ...pool];
  program.forEach((word, i) => view.setUint32(0x200 + i * 4, word >>> 0, true));
  view.setUint32(0x2c, Math.max(0x200, program.length * 4), true); // lo que ocupa, en la cabecera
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

type Draw3d = Arm9 & { store: (address: number, value: number) => void };

/**
 * Una ROM que dibuja con el 3D en la pantalla A, sobre fondo negro. `draw` escribe lo que manda en cada fotograma, y
 * `setup`, lo que manda una vez, al empezar.
 */
function scene3dRom(draw: (a: Draw3d) => void, setup: (a: Draw3d) => void = () => {}): Uint8Array {
  return arm9Rom((arm9) => {
    const { ldr, op, here, branch } = arm9;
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
    setup({ ...arm9, store });
    const frame = here();
    draw({ ...arm9, store });
    store(0x04000540, 0); //                                SWAP_BUFFERS: se dibuja en el fotograma siguiente
    branch(frame);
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
  return scene3dRom(({ ldr, op, here, raw, branch, store }) => {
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
  });
}

/**
 * Una ROM que tapa la pantalla A con cuadrados rojos. En dos sitios, uno de ellos comparte un lado casi vertical con otros
 * dos, puestos uno encima del otro, y no tiene un vértice donde se juntan: a más resolución ese vértice se redondea, y puede
 * quedar una rendija de menos de un píxel (ADR 0081). Por la de la izquierda se vería el fondo, que es negro; por la de la
 * derecha, un cuadrado azul que hay detrás.
 */
export function seamRom(): Uint8Array {
  const [TOP, BOTTOM] = [0x1000, -0x1000];
  /** Los tres cuadrados de una mitad de la pantalla. El lado común baja de `at` a `at + 2 * lean`, en 1/32 de píxel. */
  const half = (left: number, at: number, right: number, lean: number) => [
    [left, TOP],
    [at, TOP],
    [at + lean, 0],
    [left, 0],
    [left, 0],
    [at + lean, 0],
    [at + 2 * lean, BOTTOM],
    [left, BOTTOM],
    [at, TOP],
    [right, TOP],
    [right, BOTTOM],
    [at + 2 * lean, BOTTOM],
  ];
  return scene3dRom(({ store }) => {
    const squares = (color: number, z: number, corners: number[][]) => {
      store(0x04000480, color); //                          COLOR
      for (const [x, y] of corners) {
        store(0x0400048c, (((y & 0xffff) << 16) | (x & 0xffff)) >>> 0); // VTX_16: x e y…
        store(0x0400048c, z); //                            …y z
      }
    };
    store(0x040004a4, 0x001f00c0); //                       POLYGON_ATTR: opaco, las dos caras
    store(0x04000500, 1); //                                BEGIN_VTXS: cuadrados
    squares(0x7c00, 0x800, [
      [0, TOP],
      [0x1000, TOP],
      [0x1000, BOTTOM],
      [0, BOTTOM],
    ]);
    squares(0x001f, 0, half(-0x1000, -0x800, 0, 9)); //     el vértice, entre dos dieciseisavos de píxel: lo más fino que guarda melonDS
    squares(0x001f, 0, half(0, 0x800, 0x1000, 8));
    store(0x04000504, 0); //                                END_VTXS
  });
}

/**
 * Una ROM con los dos efectos que la DS añade cuando ya ha pintado la escena: la niebla y el contorno de los objetos. Son
 * dos cuadrados blancos sobre fondo negro. El de la izquierda no lleva niebla, y su contorno es verde. El de la derecha la
 * lleva entera, roja, y tiene el mismo número de polígono que el fondo (63, el más alto): la DS no lo separa de él con un
 * contorno, que sería azul.
 */
export function effectsRom(): Uint8Array {
  const [LEFT, RIGHT, TOP, BOTTOM] = [-0xc00, 0xc00, 0x800, -0x800];
  return scene3dRom(
    ({ ldr, op, store }) => {
      const square = (attributes: number, from: number, to: number) => {
        store(0x040004a4, 0x001f00c0 | attributes); //      POLYGON_ATTR: opaco, las dos caras, y su niebla y su número
        store(0x04000500, 1); //                            BEGIN_VTXS: cuadrados
        store(0x04000480, 0x7fff); //                       COLOR: blanco
        ldr(0, 0x04000494); //                              VTX_XY: x e y; la z, la del anterior (0)
        for (const [x, y] of [
          [from, TOP],
          [to, TOP],
          [to, BOTTOM],
          [from, BOTTOM],
        ]) {
          ldr(1, (((y & 0xffff) << 16) | (x & 0xffff)) >>> 0);
          op(STR, 1, 0);
        }
        store(0x04000504, 0); //                            END_VTXS
      };
      square(8 << 24, LEFT, -0x400);
      square((63 << 24) | (1 << 15), 0x400, RIGHT);
    },
    ({ ldr, op, store }) => {
      store(0x04000060, 0xa0); //                           DISP3DCNT: contornos y niebla
      store(0x04000350, 0x3f1f0000); //                     color de borrado: negro, opaco, con el número 63 y sin niebla
      store(0x04000330, 0x03e00000); //                     color del contorno de los números 8 a 15: verde
      store(0x0400033c, 0x7c000000); //                     …y de los 56 a 63: azul
      store(0x04000358, 0x001f001f); //                     color de la niebla: rojo
      ldr(0, 0x04000360);
      ldr(1, 0x7f7f7f7f); //            FOG_TABLE: entera a cualquier distancia
      for (let i = 0; i < 8; i++) op(STR + i * 4, 1, 0);
    },
  );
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
