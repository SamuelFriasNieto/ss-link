// Guarda la partida con el menú del juego, como lo haría el jugador.
import { JOYPAD, type LibretroEmulator } from '@ss-link/adapter-libretro-desktop';

const still = { x: 0, y: 0, pressed: false };
const OPTIONS = 8;

export function press(emu: LibretroEmulator, button: keyof typeof JOYPAD, frames: number, after: number) {
  emu.setInput({ buttons: 1 << JOYPAD[button], pointer: still });
  for (let i = 0; i < frames; i++) emu.runFrame();
  emu.setInput({ buttons: 0, pointer: still });
  for (let i = 0; i < after; i++) emu.runFrame();
}

const changed = (emu: LibretroEmulator, before: Uint8Array) => emu.saveRam()!.some((b, i) => b !== before[i]);

/**
 * Dónde está «Guardar»: en un sitio de la pantalla de abajo, o en un menú que se abre con X. Sus opciones dependen de la
 * partida, y recuerda la última que se usó: `option` es cuántas hay que bajar desde ahí.
 */
export type SaveButton = { x: number; y: number } | { option: number };
/** El mismo botón tras haber guardado: el menú se abre ya en él. */
export const saveAgain = (button: SaveButton): SaveButton => ('option' in button ? { option: 0 } : button);

function choose(emu: LibretroEmulator, button: SaveButton) {
  if ('option' in button) {
    press(emu, 'X', 4, 26);
    for (let i = 0; i < button.option; i++) press(emu, 'DOWN', 4, 6);
    return;
  }
  const at = { x: Math.round((button.x / 256) * 0xfffe - 0x7fff), y: Math.round(((button.y + 192) / 384) * 0xfffe - 0x7fff) };
  emu.setInput({ buttons: 0, pointer: { ...at, pressed: true } });
  for (let i = 0; i < 4; i++) emu.runFrame();
  emu.setInput({ buttons: 0, pointer: { ...at, pressed: false } });
  for (let i = 0; i < 2; i++) emu.runFrame();
}

/** Cuántas opciones hay entre la mochila y «Guardar» en ese menú: en medio está la tarjeta de entrenador. */
const FROM_BAG_TO_SAVE = 2;

/**
 * Abre la mochila por el bolsillo de las MT. Devuelve dónde queda «Guardar» después, porque el menú se abrirá en la mochila.
 */
export function showBag(emu: LibretroEmulator, save: SaveButton): SaveButton {
  if ('option' in save) {
    choose(emu, { option: save.option - FROM_BAG_TO_SAVE });
    press(emu, 'A', 4, 200);
    for (let i = 0; i < 3; i++) press(emu, 'RIGHT', 4, 60);
    return { option: FROM_BAG_TO_SAVE };
  }
  for (const [at, after] of [[{ x: 45, y: 106 }, 200], [{ x: 112, y: 16 }, 120]] as const) {
    choose(emu, at);
    for (let i = 0; i < after; i++) emu.runFrame();
  }
  return save;
}

/** Guarda y deja el juego otra vez en el mapa. False si no se ha escrito nada. */
export function saveGame(emu: LibretroEmulator, button: SaveButton): boolean {
  const before = emu.saveRam()!.slice();
  choose(emu, button);
  for (let i = 0; i < 700 && !changed(emu, before); i++) press(emu, 'A', 2, 2);
  const saved = changed(emu, before);
  for (let i = 0; i < 900; i++) emu.runFrame();
  for (let i = 0; i < 4; i++) press(emu, 'B', 4, 60);
  return saved;
}

/** Prueba las opciones del menú, volviendo atrás en cada una. `inMap`: el mapa sigue ahí (guardar no lo quita; las demás pantallas, sí). */
export function findSaveButton(emu: LibretroEmulator, touch: { x: number; y: number } | undefined, inMap: () => boolean): SaveButton {
  if (touch) return touch;
  const start = emu.saveState()!;
  for (let option = 0; option < OPTIONS; option++) {
    const before = emu.saveRam()!.slice();
    choose(emu, { option });
    press(emu, 'A', 4, 150);
    for (let i = 0; i < 8 && inMap() && !changed(emu, before); i++) press(emu, 'A', 4, 100);
    const found = changed(emu, before);
    emu.loadState(start);
    for (let i = 0; i < 30; i++) emu.runFrame();
    if (found) return { option };
  }
  throw new Error('No encuentro «Guardar» en el menú');
}
