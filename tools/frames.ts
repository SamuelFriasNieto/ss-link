/**
 * Avanza `frames` fotogramas y solo dibuja el último, como la app acelerada (ADR 0032): va bastante más deprisa, y una
 * captura hecha después enseña igualmente ese fotograma entero.
 */
export function runFrames(emu: { runFrame(draw?: boolean): void }, frames: number): void {
  for (let i = 0; i < frames; i++) emu.runFrame(i === frames - 1);
}
