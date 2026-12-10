// Qué ROMs puede cargar la ventana: solo las que ha entregado la propia app (diálogo, última ROM, `--rom`).
// La ventana no es de fiar del todo (con red recibirá datos de fuera): nunca decide ella qué archivo se abre.

export interface RomAccessDeps {
  /** Abre el diálogo para elegir una ROM, junto a la última si la hay. null si se cancela. */
  choose(lastRom: string | undefined): Promise<string | null>;
  lastRom(): string | undefined;
  rememberLastRom(path: string): void;
  exists(path: string): boolean;
  /** Arranca el motor con esa ROM. */
  load(path: string): Promise<void>;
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

  /** La última ROM, si aún existe. */
  last(): string | null {
    const last = this.deps.lastRom();
    return last && this.deps.exists(last) ? this.allow(last) : null;
  }

  /** Diálogo para elegir una ROM; la elegida pasa a ser la última. */
  async pick(): Promise<string | null> {
    const path = await this.deps.choose(this.deps.lastRom());
    if (!path) return null;
    this.allow(path);
    try {
      this.deps.rememberLastRom(path);
    } catch (err) {
      console.error('No se pudo recordar la última ROM (se carga igualmente):', err); // p. ej. disco lleno
    }
    return path;
  }

  /** Carga una ROM que pide la ventana, solo si la entregó la app y sigue existiendo. */
  async load(path: unknown): Promise<void> {
    if (typeof path !== 'string' || !this.allowed.has(path)) {
      throw new Error('Esa ROM no la ha elegido la app: usa "Cargar ROM"');
    }
    if (!this.deps.exists(path)) throw new Error('La ROM no existe');
    await this.deps.load(path);
  }
}
