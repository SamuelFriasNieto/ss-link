// Guarda la partida con el menú del juego, como lo haría el jugador.
import { JOYPAD, type LibretroEmulator } from '@ss-link/adapter-libretro-desktop';
import { runFrames } from '../frames';
import { parsePlan } from '../headless/plan';

const still = { x: 0, y: 0, pressed: false };
const OPTIONS = 8;

export function press(emu: LibretroEmulator, button: keyof typeof JOYPAD, frames: number, after: number) {
  emu.setInput({ buttons: 1 << JOYPAD[button], pointer: still });
  runFrames(emu, frames);
  emu.setInput({ buttons: 0, pointer: still });
  runFrames(emu, after);
}

const changed = (emu: LibretroEmulator, before: Uint8Array) => emu.saveRam()!.some((b, i) => b !== before[i]);

/**
 * Dónde está «Guardar»: en un sitio de la pantalla de abajo, o en un menú que se abre con X. Sus opciones dependen de la
 * partida, y recuerda la última que se usó: `option` es cuántas hay que bajar desde ahí.
 */
export type SaveButton = { x: number; y: number; /** Hay que abrir antes el menú con X. */ menu?: boolean } | { option: number };
/** El mismo botón tras haber guardado: el menú se abre ya en él. */
export const saveAgain = (button: SaveButton): SaveButton => ('option' in button ? { option: 0 } : button);

function choose(emu: LibretroEmulator, button: SaveButton) {
  if ('option' in button) {
    press(emu, 'X', 4, 26);
    for (let i = 0; i < button.option; i++) press(emu, 'DOWN', 4, 6);
    return;
  }
  if (button.menu) press(emu, 'X', 4, 100);
  const at = { x: Math.round((button.x / 256) * 0xfffe - 0x7fff), y: Math.round(((button.y + 192) / 384) * 0xfffe - 0x7fff) };
  emu.setInput({ buttons: 0, pointer: { ...at, pressed: true } });
  runFrames(emu, 4);
  emu.setInput({ buttons: 0, pointer: { ...at, pressed: false } });
  runFrames(emu, 2);
}

/** Cuántas opciones hay entre la mochila y «Guardar» en ese menú: en medio está la tarjeta de entrenador. */
const FROM_BAG_TO_SAVE = 2;

/**
 * Abre la mochila por el bolsillo de las MT, o tocando en esos sitios del menú y avisando de cada pantalla. Devuelve dónde queda «Guardar» después, porque el menú se abrirá en la mochila.
 */
export function showBag(
  emu: LibretroEmulator,
  save: SaveButton,
  touch: { x: number; y: number; after: number }[] = [],
  shown: (screen: number) => void = () => {},
): SaveButton {
  if (touch.length) {
    press(emu, 'X', 4, 100);
    for (const [i, { after, ...at }] of touch.entries()) {
      choose(emu, at);
      runFrames(emu, after);
      shown(i + 1);
    }
    return save;
  }
  if ('option' in save) {
    choose(emu, { option: save.option - FROM_BAG_TO_SAVE });
    press(emu, 'A', 4, 200);
    for (let i = 0; i < 3; i++) press(emu, 'RIGHT', 4, 60);
    return { option: FROM_BAG_TO_SAVE };
  }
  for (const [at, after] of [
    [{ x: 45, y: 106 }, 200],
    [{ x: 112, y: 16 }, 120],
  ] as const) {
    choose(emu, at);
    runFrames(emu, after);
  }
  return save;
}

/** Guarda y deja el juego otra vez en el mapa. False si no se ha escrito nada. */
export function saveGame(emu: LibretroEmulator, button: SaveButton): boolean {
  const before = emu.saveRam()!.slice();
  choose(emu, button);
  for (let i = 0; i < 700 && !changed(emu, before); i++) press(emu, 'A', 2, 2);
  const saved = changed(emu, before);
  runFrames(emu, 900);
  for (let i = 0; i < 4; i++) press(emu, 'B', 4, 60);
  return saved;
}

/** Prueba las opciones del menú, volviendo atrás en cada una. `inMap`: el mapa sigue ahí (guardar no lo quita; las demás pantallas, sí). */
export function findSaveButton(emu: LibretroEmulator, touch: { x: number; y: number; menu?: boolean } | undefined, inMap: () => boolean): SaveButton {
  if (touch) return touch;
  const start = emu.saveState()!;
  for (let option = 0; option < OPTIONS; option++) {
    const before = emu.saveRam()!.slice();
    choose(emu, { option });
    press(emu, 'A', 4, 150);
    for (let i = 0; i < 8 && inMap() && !changed(emu, before); i++) press(emu, 'A', 4, 100);
    const found = changed(emu, before);
    emu.loadState(start);
    runFrames(emu, 30);
    if (found) return { option };
  }
  throw new Error('No encuentro «Guardar» en el menú');
}

const TO_THE_MAP: unknown = [
  { wait: 400 },
  { press: 'START', after: 120 },
  { press: 'A', after: 120 },
  { press: 'A', after: 120 },
  { press: 'A', after: 200 },
  { press: 'A', after: 300 },
  { press: 'B', after: 60 },
];
/** Del arranque al mapa, con las pulsaciones del juego si no le valen las de siempre. */
export function toTheMap(emu: LibretroEmulator, steps: unknown = TO_THE_MAP) {
  for (const step of parsePlan(steps)) {
    if ('wait' in step) runFrames(emu, step.wait);
    else if ('press' in step) {
      emu.setInput({ buttons: step.press.reduce((m, b) => m | (1 << JOYPAD[b]), 0), pointer: still });
      runFrames(emu, step.frames);
      emu.setInput({ buttons: 0, pointer: still });
      runFrames(emu, step.after);
    }
  }
}
