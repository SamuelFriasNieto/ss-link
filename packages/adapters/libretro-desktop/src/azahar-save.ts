import { closeSync, existsSync, mkdirSync, openSync, readFileSync, readSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { GameSave } from './game-save';

/** La ficha que la consola guarda junto a cada partida: cómo se creó. Es la de Pokémon X e Y; otro juego puede tener otra. */
const METADATA = Buffer.from('00000400010000000100000001000000', 'hex');
/** Cuántos fotogramas seguidos sin cambios hacen falta para dar el archivo por terminado. Con `LOOK_EVERY`, se entrega entre 40 y 49 después de escribirse. */
export const QUIET_FRAMES = 30;
/** Cada cuántos fotogramas se mira el archivo. */
const LOOK_EVERY = 10;

/** El identificador del título de un cartucho de 3DS (NCSD), en hexadecimal, o null si no lo es. */
function titleIdOf(romPath: string): string | null {
  const file = openSync(romPath, 'r');
  try {
    const at = (position: number, length: number) => {
      const bytes = Buffer.alloc(length);
      return readSync(file, bytes, 0, length, position) === length ? bytes : null;
    };
    const cartridge = at(0x100, 0x24);
    if (cartridge?.toString('latin1', 0, 4) !== 'NCSD') return null;
    const game = at(cartridge.readUInt32LE(0x20) * 0x200 + 0x100, 0x20);
    if (game?.toString('latin1', 0, 4) !== 'NCCH') return null;
    return game.readBigUInt64LE(0x18).toString(16).padStart(16, '0');
  } finally {
    closeSync(file);
  }
}

/** La carpeta de un título en la tarjeta SD de imitación. `root`: la que contiene la de Azahar. */
function titleFolder(root: string, titleId: string): string {
  const zeros = '0'.repeat(32);
  return join(root, 'Azahar', 'sdmc', 'Nintendo 3DS', zeros, zeros, 'title', titleId.slice(0, 8), titleId.slice(8));
}
const saveIn = (title: string) => join(title, 'data', '00000001', 'main');

/** Un archivo en el que el juego puede guardar: cómo estaba la última vez que se miró, y cómo cuando se entregó. */
class SaveFile {
  private seen: string | null;
  private delivered: string | null;
  private quiet = 0;

  /** Lo que ya haya en el archivo cuenta como entregado. */
  constructor(readonly path: string) {
    this.seen = this.delivered = this.look();
  }

  /** La partida, si hay una nueva y lleva `QUIET_FRAMES` sin cambiar. Se llama cada `LOOK_EVERY` fotogramas. */
  next(): Uint8Array | null {
    const now = this.look();
    this.quiet = now === this.seen ? this.quiet + LOOK_EVERY : 0;
    this.seen = now;
    if (now === null || now === this.delivered || this.quiet < QUIET_FRAMES) return null;
    try {
      const save = new Uint8Array(readFileSync(this.path));
      this.delivered = now;
      return save;
    } catch (err) {
      console.warn('No se pudo leer la partida de 3DS; se reintenta:', err);
      return null;
    }
  }

  /** Algo que cambia cada vez que se escribe el archivo. Null si no está o está vacío: el juego lo está creando. */
  private look(): string | null {
    const stat = statSync(this.path, { bigint: true, throwIfNoEntry: false });
    return stat?.isFile() && stat.size > 0n ? `${stat.size} ${stat.mtimeNs}` : null;
  }
}

/**
 * La partida en Azahar: un archivo dentro de una carpeta que imita la tarjeta SD, que el juego lee y escribe por su
 * cuenta. La buena es el `.sav` de la app; esta es la copia con la que se juega. La carpeta va por título, así que dos
 * ROMs del mismo juego la comparten: por eso se vacía al arrancar.
 *
 * El núcleo no avisa de cuándo termina de guardar. Pokémon X e Y escriben el archivo entero en un fotograma, pero otro
 * juego podría tardar varios: solo se entrega cuando lleva `QUIET_FRAMES` sin cambiar. Se cuentan fotogramas y no
 * tiempo: con el juego en pausa, una partida a medias seguiría a medias.
 *
 * Si la carpeta de partidas no existía al cargar la ROM, el núcleo usaba sin avisar la de Azahar en la cuenta (#588). Quien
 * empezó así tiene allí su partida: `misplaced` la encuentra, y como sus estados llevan dentro esa ruta, tras cargar uno se
 * mira también allí. Esa carpeta puede ser de alguien que usa Azahar por su cuenta: aquí solo se lee.
 */
export class AzaharSave implements GameSave {
  private titleId: string | null = null;
  /** El archivo de la partida, o null si lo que se ha cargado no tiene título. */
  private file: SaveFile | null = null;
  /** El de la carpeta de la cuenta, desde que se carga un estado. */
  private stray: SaveFile | null = null;
  private complete: Uint8Array | null = null;
  private frames = 0;

  /** `saveDir`: la carpeta de partidas que se le da al núcleo. `accountDir`: donde Azahar pone la suya si no puede usar esa. */
  constructor(
    private readonly saveDir: string,
    private readonly accountDir = process.env.APPDATA,
  ) {}

  /**
   * Solo si este juego no ha llegado a funcionar nunca con la carpeta de partidas: si ha funcionado, la de la cuenta es de
   * Azahar, o ya se trajo para otra ROM. Si no se puede leer, falla: sin ella el juego empezaría de cero, y ya no se buscaría más.
   */
  misplaced(romPath: string): Uint8Array | null {
    const titleId = titleIdOf(romPath);
    if (!titleId || !this.accountDir || existsSync(titleFolder(this.saveDir, titleId))) return null;
    const file = saveIn(titleFolder(this.accountDir, titleId));
    const save = existsSync(file) ? new Uint8Array(readFileSync(file)) : null;
    return save?.length ? save : null;
  }

  /** Falla si no puede quitar la partida que hubiera: el juego seguiría la de otra ROM. */
  start(romPath: string): void {
    this.titleId = titleIdOf(romPath);
    if (!this.titleId) return;
    const title = titleFolder(this.saveDir, this.titleId);
    rmSync(join(title, 'data'), { recursive: true, force: true, maxRetries: 5 });
    this.file = new SaveFile(saveIn(title));
  }

  read(): Uint8Array | null {
    return this.complete;
  }

  write(data: Uint8Array): boolean {
    if (!this.file) return false;
    const { path } = this.file;
    try {
      const folder = dirname(path);
      mkdirSync(folder, { recursive: true });
      writeFileSync(`${folder}.metadata`, METADATA);
      writeFileSync(path, data);
    } catch (err) {
      console.error('No se pudo colocar la partida de 3DS:', err);
      return false;
    }
    this.complete = data.slice();
    this.file = new SaveFile(path);
    return true;
  }

  advanced(): void {
    if (++this.frames % LOOK_EVERY !== 0) return;
    this.complete = this.file?.next() ?? this.stray?.next() ?? this.complete;
  }

  /** El estado, tal cual. Desde que se carga, el juego puede guardar en la carpeta de la cuenta. */
  fromState(state: Uint8Array) {
    const restore = () => {
      if (this.titleId && this.accountDir) this.stray ??= new SaveFile(saveIn(titleFolder(this.accountDir, this.titleId)));
      return true;
    };
    return { state, restore };
  }
}
