// Qué ROMs puede cargar la ventana: solo las que ha entregado la propia app (selector, `--rom`).
// La ventana no es de fiar del todo (con red recibirá datos de fuera): nunca decide ella qué archivo se abre.

import type { Locale } from '@ss-link/core';
import { texts } from '../texts';

export interface RomAccessDeps {
  locale(): Locale;
  rememberLastRom(path: string): void;
  exists(path: string): boolean;
  /** Arranca el motor con esa ROM y dice cuál es en la biblioteca. */
  load(path: string): Promise<string>;
}

export class RomAccess {
  /** Rutas que la app ha entregado a la ventana. */
  private readonly allowed = new Set<string>();

  constructor(private readonly deps: RomAccessDeps) {}

  /** Apunta una ruta que da la app (p. ej. `--rom`) y la devuelve. */
  allow(path: string): string {
    this.allowed.add(path);
    return path;
  }

  /** Carga una ROM que pide la ventana, solo si la entregó la app y sigue existiendo. */
  async load(path: unknown): Promise<string> {
    const t = texts[this.deps.locale()].library;
    if (typeof path !== 'string' || !this.allowed.delete(path)) {
      throw new Error(t.notChosen);
    }
    if (!this.deps.exists(path)) throw new Error(t.missing);
    const id = await this.deps.load(path);
    try {
      this.deps.rememberLastRom(path);
    } catch (err) {
      // La biblioteca ya está guardada. Esta ruta es para el diálogo y las herramientas.
      console.error('No se pudo recordar la carpeta de la ROM', err);
    }
    return id;
  }
}
