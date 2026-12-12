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
