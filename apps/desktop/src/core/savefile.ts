import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

/** La partida guardada del juego (memoria de guardado del cartucho) en un archivo .sav. */
export class SaveFile {
  private last: Uint8Array | null = null;

  constructor(readonly path: string) {}

  /** Copia el archivo a la memoria del núcleo. Devuelve false si no hay archivo. */
  restoreInto(mem: Uint8Array): boolean {
    if (!existsSync(this.path)) {
      this.last = mem.slice();
      return false;
    }
    const data = readFileSync(this.path);
    mem.set(data.subarray(0, mem.length));
    this.last = mem.slice();
    return true;
  }

  /** Escribe solo si la memoria ha cambiado desde la última escritura. */
  flushIfChanged(mem: Uint8Array): boolean {
    if (this.last && this.last.length === mem.length && this.last.every((b, i) => b === mem[i])) return false;
    this.flush(mem);
    return true;
  }

  /** Escribe siempre, de forma atómica (archivo temporal + renombrar). */
  flush(mem: Uint8Array): void {
    mkdirSync(dirname(this.path), { recursive: true });
    const tmp = `${this.path}.tmp`;
    writeFileSync(tmp, mem);
    renameSync(tmp, this.path);
    this.last = mem.slice();
  }
}
