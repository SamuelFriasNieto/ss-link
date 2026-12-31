import { closeSync, mkdirSync, openSync, readFileSync, readSync, rmSync, statSync, writeFileSync } from 'node:fs';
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

/**
 * La partida en Azahar: un archivo dentro de una carpeta que imita la tarjeta SD, que el juego lee y escribe por su
 * cuenta. La buena es el `.sav` de la app; esta es la copia con la que se juega. La carpeta va por título, así que dos
 * ROMs del mismo juego la comparten: por eso se vacía al arrancar.
 *
 * El núcleo no avisa de cuándo termina de guardar. Pokémon X e Y escriben el archivo entero en un fotograma, pero otro
 * juego podría tardar varios: solo se entrega cuando lleva `QUIET_FRAMES` sin cambiar. Se cuentan fotogramas y no
 * tiempo: con el juego en pausa, una partida a medias seguiría a medias.
 */
export class AzaharSave implements GameSave {
  /** El archivo de la partida, o null si lo que se ha cargado no tiene título. */
  private file: string | null = null;
  private complete: Uint8Array | null = null;
  /** Cómo estaba el archivo la última vez que se miró, y cómo cuando se entregó. */
  private seen: string | null = null;
  private delivered: string | null = null;
  private frames = 0;
  private quiet = 0;

  /** `saveDir`: la carpeta de partidas que se le da al núcleo. */
  constructor(private readonly saveDir: string) {}

  /** Falla si no puede crear la carpeta o quitar la partida que hubiera: el juego guardaría donde la app no mira, o seguiría la de otra ROM. */
  start(romPath: string): void {
    const folder = join(this.saveDir, 'Azahar');
    // El núcleo crea esta carpeta, pero no la de partidas, que falta hasta que se guarda una partida o se abre un juego de DS.
    // Si no puede, guarda sin avisar en la que Azahar tiene en la cuenta, y la app no ve la partida. En un Mac se crea desde la
    // primera versión. En Windows aún no: quien empezó así tiene allí su única partida, y el juego dejaría de verla. Antes hay que
    // traérsela y contar con sus estados, que guardan en la carpeta vieja (ADR 0074).
    if (process.platform === 'darwin') mkdirSync(folder, { recursive: true });
    const titleId = titleIdOf(romPath);
    if (!titleId) return;
    const zeros = '0'.repeat(32);
    const title = join(folder, 'sdmc', 'Nintendo 3DS', zeros, zeros, 'title', titleId.slice(0, 8), titleId.slice(8));
    rmSync(join(title, 'data'), { recursive: true, force: true, maxRetries: 5 });
    this.file = join(title, 'data', '00000001', 'main');
  }

  read(): Uint8Array | null {
    return this.complete;
  }

  write(data: Uint8Array): boolean {
    if (!this.file) return false;
    try {
      const folder = dirname(this.file);
      mkdirSync(folder, { recursive: true });
      writeFileSync(`${folder}.metadata`, METADATA);
      writeFileSync(this.file, data);
    } catch (err) {
      console.error('No se pudo colocar la partida de 3DS:', err);
      return false;
    }
    this.complete = data.slice();
    this.seen = this.delivered = this.look();
    return true;
  }

  advanced(): void {
    if (!this.file || ++this.frames % LOOK_EVERY !== 0) return;
    const now = this.look();
    this.quiet = now === this.seen ? this.quiet + LOOK_EVERY : 0;
    this.seen = now;
    if (now === null || now === this.delivered || this.quiet < QUIET_FRAMES) return;
    try {
      this.complete = new Uint8Array(readFileSync(this.file));
      this.delivered = now;
    } catch (err) {
      console.warn('No se pudo leer la partida de 3DS; se reintenta:', err);
    }
  }

  /** Algo que cambia cada vez que se escribe el archivo. Null si no está o está vacío: el juego lo está creando. */
  private look(): string | null {
    const stat = statSync(this.file!, { bigint: true, throwIfNoEntry: false });
    return stat?.isFile() && stat.size > 0n ? `${stat.size} ${stat.mtimeNs}` : null;
  }
}
