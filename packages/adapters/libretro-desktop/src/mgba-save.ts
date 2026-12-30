import { CartridgeSave } from './game-save';

/** Lo que acaba un estado con partida: cuánto mide ella y esta marca («SAVE»). */
const FOOTER = 8;
const MARK = 0x4556_4153;

/**
 * La partida de GBA. Hay emuladores que le añaden detrás la hora de su reloj (16 bytes), que no cabe en el cartucho y el
 * núcleo descarta. Aquí nadie la usa, porque el juego sigue la hora del PC, pero se conserva tal cual: así la partida
 * vuelve a ese emulador sin haber perdido nada.
 *
 * Los estados de mGBA no la reponen al cargarlos, y el juego se quedaría con una de otro momento (ADR 0025): por eso se
 * añade a cada uno. Lo de detrás no va en él: no es del juego.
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

  addToState(state: Uint8Array): Uint8Array {
    const save = super.read() ?? new Uint8Array(0);
    const whole = new Uint8Array(state.length + save.length + FOOTER);
    whole.set(state);
    whole.set(save, state.length);
    const footer = new DataView(whole.buffer, state.length + save.length);
    footer.setUint32(0, save.length, true);
    footer.setUint32(4, MARK, true);
    return whole;
  }

  fromState(data: Uint8Array): { state: Uint8Array; restore(): boolean } | null {
    const end = data.length - FOOTER;
    if (end < 0) return null;
    const footer = new DataView(data.buffer, data.byteOffset + end, FOOTER);
    const from = end - footer.getUint32(0, true);
    if (footer.getUint32(4, true) !== MARK || from < 0) return null;
    const save = data.subarray(from, end);
    return { state: data.subarray(0, from), restore: () => !save.length || super.write(save) };
  }
}
