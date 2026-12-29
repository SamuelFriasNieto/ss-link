import { CartridgeSave } from './game-save';

/**
 * La partida de GBA. Hay emuladores que le añaden detrás la hora de su reloj (16 bytes), que no cabe en el cartucho y el
 * núcleo descarta. Aquí nadie la usa, porque el juego sigue la hora del PC, pero se conserva tal cual: así la partida
 * vuelve a ese emulador sin haber perdido nada.
 */
export class MgbaSave extends CartridgeSave {
  /** Lo que venía detrás de la partida. */
  private extra = new Uint8Array(0);

  override read(): Uint8Array | null {
    const save = super.read();
    if (!save || !this.extra.length) return save;
    const whole = new Uint8Array(save.length + this.extra.length);
    whole.set(save);
    whole.set(this.extra, save.length);
    return whole;
  }

  override write(data: Uint8Array): boolean {
    if (!super.write(data)) return false;
    this.extra = data.slice(super.read()?.length);
    return true;
  }
}
