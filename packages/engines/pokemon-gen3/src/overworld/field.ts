// El mapa en marcha y sus personajes, tal como los guarda Esmeralda (los nombres de pokeemerald, en `versions.ts`).
import type { ScreenSpot } from '@ss-link/family-pokemon';
import { type Game, u32, view } from '../readers';
import { program } from '../game';

const { place } = program;
/** Alrededor del mapa el juego pone siete casillas de los de al lado, y los personajes las cuentan. */
export const BORDER = 7;
const OBJECT = {
  size: 0x24,
  count: 16,
  flags: 0x00,
  more: 0x01,
  isPlayer: 0x02,
  sprite: 0x04,
  graphic: 0x05,
  id: 0x08,
  height: 0x0b,
  x: 0x10,
  y: 0x12,
  facing: 0x18,
  order: 0x1c,
};
const FLAG = { active: 0x01, ordered: 0x40, orderDone: 0x80 };
/** En el segundo byte. */
const INVISIBLE = 0x20;
const SPRITE = { size: 0x44, count: 64, routine: 0x1c, x: 0x20, y: 0x22, x2: 0x24, y2: 0x26, cornerY: 0x29, data: 0x2e, marks: 0x3e };
const MARK = { inUse: 0x01, /** Se mueve con la cámara. */ withCamera: 0x02 };
/** En lo suelto de un Pokémon de Surf: cómo se balancea, y a quién lleva. */
const MOUNT = { bob: SPRITE.data, rider: SPRITE.data + 4 };
const BOB_BOTH = 1;
const AVATAR = { size: 0x08, flags: 0, object: 5, preventStep: 6, gender: 7 };
export const RIDING = { machBike: 0x02, acroBike: 0x04, surf: 0x08, underwater: 0x10, dash: 0x80 };
const FADING = { at: 0x07, bit: 0x80 };
/** La cabeza queda a esto de los pies. */
const HEAD = 24;

/** Un personaje del mapa. */
export interface MapObject {
  /** Su hueco, y dónde está en la memoria. */
  slot: number;
  at: number;
  flags: number;
  hidden: boolean;
  sprite: number;
  graphic: number;
  id: number;
  /** La altura a la que se le dibuja. En una casilla de paso (un puente, una escalera) es la de antes. */
  height: number;
  x: number;
  y: number;
  /** 0 abajo, 1 arriba, 2 izquierda, 3 derecha: el orden de las órdenes del juego. */
  facing: number;
}

/** Un Pokémon de Surf y el hueco de quien lleva encima. */
export interface Mount {
  at: number;
  rider: number;
  bobbing: boolean;
}

export interface Field {
  map: number;
  /** El jugador no puede moverse: un menú, un diálogo, una puerta, un fundido… */
  busy: boolean;
  /** La chica es la 1. */
  gender: number;
  riding: number;
  player: MapObject;
  objects: MapObject[];
  mounts: Mount[];
  spot(o: MapObject): ScreenSpot;
}

/** El mapa en marcha, o null: el título, un combate, una pantalla que lo tapa, o a medio cargar. */
export function readField(game: Game): Field | null {
  const { version } = game;
  const { functions } = version;
  if (u32(game, version.main + program.screen) !== (functions.fieldScreen | 1) || u32(game, version.mapHeader) === 0) return null;
  const block = u32(game, version.saveBlock1);
  const here = block ? view(game, block + place.at, place.size) : null;
  const avatar = view(game, version.avatar, AVATAR.size)?.raw;
  const objects = view(game, version.objects, OBJECT.count * OBJECT.size)?.raw;
  const sprites = view(game, version.sprites, SPRITE.count * SPRITE.size)?.raw;
  if (!here || !avatar || !objects || !sprites) return null;

  const o = new DataView(objects.buffer, objects.byteOffset, objects.byteLength);
  const s = new DataView(sprites.buffer, sprites.byteOffset, sprites.byteLength);
  const all: MapObject[] = [];
  for (let slot = 0; slot < OBJECT.count; slot++) {
    const at = slot * OBJECT.size;
    const flags = o.getUint8(at + OBJECT.flags);
    if (!(flags & FLAG.active)) continue;
    all.push({
      slot,
      at: version.objects + at,
      flags,
      hidden: (o.getUint8(at + OBJECT.more) & INVISIBLE) !== 0,
      sprite: o.getUint8(at + OBJECT.sprite),
      graphic: o.getUint8(at + OBJECT.graphic),
      id: o.getUint8(at + OBJECT.id),
      height: o.getUint8(at + OBJECT.height) >> 4,
      x: o.getInt16(at + OBJECT.x, true) - BORDER,
      y: o.getInt16(at + OBJECT.y, true) - BORDER,
      facing: ((o.getUint8(at + OBJECT.facing) & 0x0f) - 1) & 3,
    });
  }
  const player = all.find((c) => c.slot === avatar[AVATAR.object]);
  if (!player || !(o.getUint8(player.slot * OBJECT.size + OBJECT.isPlayer) & 1)) return null;

  const mounts: Mount[] = [];
  for (let at = 0; at < s.byteLength; at += SPRITE.size) {
    if (!(s.getUint8(at + SPRITE.marks) & MARK.inUse) || s.getUint32(at + SPRITE.routine, true) !== (functions.updateSurfMount | 1)) continue;
    mounts.push({ at: version.sprites + at, rider: s.getUint16(at + MOUNT.rider, true), bobbing: (s.getUint16(at + MOUNT.bob, true) & 0x0f) !== 0 });
  }
  const locked = view(game, version.controlsLocked, 1)?.raw[0] !== 0;
  const fading = ((view(game, version.fade + FADING.at, 1)?.raw[0] ?? 0) & FADING.bit) !== 0;
  const camera = view(game, version.spriteOffset, 4);
  const move = camera ? new DataView(camera.raw.buffer, camera.raw.byteOffset, 4) : null;
  return {
    map: (here.raw[place.group] << 8) | here.raw[place.map],
    busy: locked || fading || avatar[AVATAR.preventStep] !== 0,
    gender: avatar[AVATAR.gender],
    riding: avatar[AVATAR.flags],
    player,
    objects: all,
    mounts,
    spot({ sprite }) {
      const at = Math.min(sprite, SPRITE.count - 1) * SPRITE.size;
      const follows = (s.getUint8(at + SPRITE.marks) & MARK.withCamera) !== 0;
      const [dx, dy] = follows && move ? [move.getInt16(0, true), move.getInt16(2, true)] : [0, 0];
      const middle = s.getInt16(at + SPRITE.y, true) + s.getInt16(at + SPRITE.y2, true) + dy;
      return { screen: 0, x: s.getInt16(at + SPRITE.x, true) + s.getInt16(at + SPRITE.x2, true) + dx, y: middle - s.getInt8(at + SPRITE.cornerY) - HEAD };
    },
  };
}

/** Ha terminado lo que se le mandó y admite otra orden. */
export const isIdle = ({ flags }: MapObject) => !(flags & FLAG.ordered) || (flags & FLAG.orderDone) !== 0;

/** Da una orden de movimiento a un personaje, como las que da el juego a los suyos. */
export function giveOrder({ memory, region, version }: Game, c: MapObject, order: number): void {
  // Por qué paso va la orden lo lleva su dibujo.
  memory.write(region, version.sprites + c.sprite * SPRITE.size + SPRITE.data + 4, Uint8Array.of(0, 0));
  memory.write(region, c.at + OBJECT.order, Uint8Array.of(order));
  memory.write(region, c.at + OBJECT.flags, Uint8Array.of((c.flags | FLAG.ordered) & ~FLAG.orderDone));
}

/** Que el Pokémon de Surf y quien lleva encima suban y bajen a la vez. */
export const bob = ({ memory, region }: Game, { at }: Mount) => memory.write(region, at + MOUNT.bob, Uint8Array.of(BOB_BOTH, 0));

/** Dónde lleva un personaje su número y su mapa, para comprobar que sigue siendo él. */
export const idAddress = (c: MapObject) => c.at + OBJECT.id;
/** Y un Pokémon de Surf, su rutina. */
export const routineAddress = (m: Mount) => m.at + SPRITE.routine;
