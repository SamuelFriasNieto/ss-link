// La ropa de un personaje de X e Y: los 16 bytes con los que la guarda la partida, que son los que viajan por la sala, y el
// conjunto que hace el juego con ellos, que es lo que llevan los personajes del mapa.
import type { ActorLook } from '@ss-link/family-pokemon';
import { program } from '../game';
import { bytes, follow, type Game, started } from '../readers';

const { outfit: SAVED, blocks } = program.story;
const { outfit: OUTFIT } = program.dress;

/** Un conjunto: el aspecto y el cuerpo, que son bytes en hexadecimal. Como texto, para compararlos y buscarlos. */
export type Outfit = `${ActorLook}:${string}`;

const toHex = (raw: Uint8Array) => Array.from(raw, (b) => b.toString(16).padStart(2, '0')).join('');
export const fromHex = (text: string) => Uint8Array.from(text.match(/../g) ?? [], (pair) => parseInt(pair, 16));

/** La piel, en los bits 6 y 7. El juego corrige lo que no cuadra en lo demás, pero esto no: solo valen las que se han visto. */
const skinOf = (raw: Uint8Array) => raw[0] >> 6;

/** Los 16 bytes de una ropa que llega por la sala, o null si no se puede dar al juego. */
export function outfitBytes(text: string | undefined): Uint8Array | null {
  const raw = text === undefined ? null : fromHex(text);
  return raw?.length === SAVED.size && skinOf(raw) > 0 ? raw : null;
}

/** La ropa del jugador, tal como viaja, o null si no se puede leer. */
export function ownOutfit(game: Game): string | null {
  if (!game.version.program.dress) return null;
  const at = started(game);
  const data = typeof at === 'number' && follow(game, at + program.gameData);
  const raw = data && bytes(game, data + blocks.trainer.memory + SAVED.at, SAVED.size);
  return raw && skinOf(raw) > 0 ? toHex(raw) : null;
}

export const outfitOf = (look: ActorLook, body: Uint8Array): Outfit => `${look}:${toHex(body)}`;
export const lookOf = (outfit: Outfit) => outfit.slice(0, outfit.indexOf(':')) as ActorLook;
export const bodyOf = (outfit: Outfit) => fromHex(outfit.slice(outfit.indexOf(':') + 1));

/** El conjunto de esa ficha, o null si no hay, no se puede leer o es de las piezas del jugador. */
export function readOutfit(game: Game, sheet: DataView): Outfit | null {
  const at = sheet.getUint32(OUTFIT.body, true);
  const body = at && sheet.getUint8(OUTFIT.mark) === 0 ? bytes(game, at, OUTFIT.bodySize) : null;
  return body && outfitOf(sheet.getUint8(OUTFIT.shape) === 1 ? 'boy' : 'girl', body);
}

/** Una ficha para dársela al juego, con las piezas de los que no son el jugador. `body`: dónde va a estar el cuerpo. */
export function outfitSheet(look: ActorLook, body: number): Uint8Array {
  const raw = new Uint8Array(OUTFIT.size).fill(0xff);
  raw[0] = 0;
  raw[OUTFIT.shape] = look === 'boy' ? 1 : 0;
  raw[OUTFIT.mark] = 0;
  new DataView(raw.buffer).setUint32(OUTFIT.body, body, true);
  return raw;
}
