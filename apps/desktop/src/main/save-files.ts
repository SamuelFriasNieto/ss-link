// Las ventanas de Windows para exportar e importar una partida (ADR 0081). La ventana de la app nunca da ni elige una ruta:
// solo recibe los bytes del archivo que ha abierto el jugador, o entrega los que hay que guardar donde él diga.
import { basename } from 'node:path';

/** La partida más grande que se acepta. Las de estas consolas no llegan a 1 MB; lo demás es un archivo equivocado, y no se lee. */
const MAX_SIZE = 16 * 1024 * 1024;

export interface PickedSave {
  data: Uint8Array;
  /** Cómo se llama el archivo, sin su carpeta. */
  name: string;
  /** La carpeta de la app donde va la copia de la partida de antes. */
  backups: string;
}

export interface SaveFilesDeps {
  /** Pregunta dónde guardar; null si se cancela. */
  askWhere(suggested: string): Promise<string | null>;
  /** Pregunta qué archivo abrir; null si se cancela. */
  askWhich(): Promise<string | null>;
  size(path: string): Promise<number>;
  read(path: string): Promise<Uint8Array>;
  write(path: string, data: Uint8Array): Promise<void>;
  /** El nombre de la partida del juego abierto, sin extensión. */
  playing(): string | null;
  backups: string;
  tooBig(): string;
}

export class SaveFiles {
  constructor(private readonly deps: SaveFilesDeps) {}

  /** Guarda la copia donde diga el jugador. False si lo cancela. */
  async store(data: unknown): Promise<boolean> {
    if (!(data instanceof Uint8Array) || data.length > MAX_SIZE) throw new Error(this.deps.tooBig());
    const path = await this.deps.askWhere(`${this.deps.playing() ?? 'ss-link'}.sav`);
    if (!path) return false;
    await this.deps.write(path, data);
    return true;
  }

  async pick(): Promise<PickedSave | null> {
    const path = await this.deps.askWhich();
    if (!path) return null;
    if ((await this.deps.size(path)) > MAX_SIZE) throw new Error(this.deps.tooBig());
    return { data: await this.deps.read(path), name: basename(path), backups: this.deps.backups };
  }
}
