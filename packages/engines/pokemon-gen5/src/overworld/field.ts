// El mapa en marcha y sus personajes, tal como los guarda el juego. Comprobado en `IRAS` y en `IRBS`.
import type { Memory, MemoryView } from '@ss-link/core';
import type { Camera, Vec } from '@ss-link/system-nds';
import { program } from '../game';

const MANAGER = { size: 0x1c, max: 0x04, actors: 0x18 };
const MAX_ACTORS = 64;
/** Un personaje. `position`: `fx32`, con una casilla en los 16 bits altos (son 16 unidades del mapa 3D). */
const ACTOR = {
  size: 0x100, marks: 0x00, more: 0x04, uid: 0x08, sprite: 0x0c, script: 0x14, facing: 0x18, order: 0x26, step: 0x2a, x: 0x3c, height: 0x3e, z: 0x40, position: 0x44, task: 0x84,
};
const TASK_DATA = 0x10;
const CAMERA = { size: 0x44, fovySin: 0x04, fovyCos: 0x08, aspect: 0x0c, near: 0x14, position: 0x20, up: 0x2c, target: 0x38 };

/** Una casilla, en las posiciones del juego. */
export const TILE = 0x10000;
export const PLAYER_ID = 0xff;

/** Las marcas de un personaje: están en dos palabras. */
export const MARK = { exists: 0x01, hidden: 0x04, /** El juego no lo borra al cruzar a la zona de al lado. */ stays: 0x20, noCollision: 0x80 };
export const MORE = { ordered: 0x200, orderDone: 0x400, /** No se para cuando hablas con alguien. */ unpaused: 0x80000, /** El juego no lo escribe en la partida. */ unsaved: 0x100000 };

/** Cómo mueve el juego las piernas de un personaje, cuando no sigue una orden. */
const STEP = { still: 0, walking: 3 };

export interface MapCharacter {
  at: number;
  marks: number;
  more: number;
  uid: number;
  sprite: number;
  /** El guion que se abre al hablarle. */
  script: number;
  /** 0 arriba, 1 abajo, 2 izquierda, 3 derecha. */
  facing: number;
  order: number;
  x: number;
  z: number;
  /** La altura de su casilla, entera. */
  height: number;
  /** Dónde está, a la altura de sus pies: X, altura y Z. */
  position: Vec;
}

export interface Field {
  at: number;
  /** El sistema del juego, y el montón de memoria del mapa, para sus funciones. */
  game: number;
  heap: number;
  /** El evento en marcha (0 si no lo hay) y dónde se apunta. */
  event: number;
  eventAt: number;
  /** Los botones que se acaban de pulsar. */
  pressed: number;
  map: number;
  /** Hay un evento en marcha: un menú, un diálogo, una puerta, un combate que empieza… */
  busy: boolean;
  /** En este mapa hay sitios por los que no se anda por casillas (Ciudad Porcelana, algunos puentes). */
  offGrid: boolean;
  /** El gestor de personajes del juego. */
  manager: number;
  /** Los efectos del mapa, donde vive el Pokémon de Surf. */
  effects: number;
  player: MapCharacter;
  /** La tarea que mueve al protagonista en cada fotograma. */
  playerTask: number;
  characters: MapCharacter[];
  /** La cámara con la que se dibuja el mapa, o null si no cuadra. */
  camera: Camera | null;
}

/** Lo lejos que puede estar el protagonista de donde dice el juego que estás: uno de los dos va un paso por detrás. */
const NEAR = 1.5 * TILE;

/** `none`: no hay ningún mapa en marcha. `odd`: lo hay, pero no tiene la forma que debe. */
export function readField(memory: Memory, region: string, gamePointer: number): Field | 'none' | 'odd' {
  const part = (address: number | null | undefined, length: number): MemoryView | null => (address ? memory.read(region, { address, length }) : null);
  const u32 = (address: number) => part(address, 4)?.u32(address) ?? 0;
  const vec = (view: MemoryView, at: number): Vec => [view.u32(at)! | 0, view.u32(at + 4)! | 0, view.u32(at + 8)! | 0];

  const at = u32(gamePointer);
  if (!at) return 'none';
  const game = part(at, program.location + 0x10);
  if (!game) return 'odd';
  const running = game.u32(at + program.map.running)!;
  if (!running) return 'none';
  const map = game.u32(at + program.location)!;
  const location = vec(game, at + program.location + 4);
  const manager = u32(game.u32(at + program.data)! + program.map.manager);
  const header = part(manager, MANAGER.size);
  if (!header || map >= program.maps) return 'odd';
  const max = header.u16(manager + MANAGER.max)!;
  const first = header.u32(manager + MANAGER.actors)!;
  const actors = max >= 1 && max <= MAX_ACTORS ? part(first, max * ACTOR.size) : null;
  if (!actors) return 'odd';

  const characters: MapCharacter[] = [];
  for (let i = 0; i < max; i++) {
    const a = first + i * ACTOR.size;
    const marks = actors.u32(a)!;
    if (!(marks & MARK.exists)) continue;
    const u16 = (offset: number) => actors.u16(a + offset)!;
    characters.push({
      at: a,
      marks,
      more: actors.u32(a + ACTOR.more)!,
      uid: u16(ACTOR.uid),
      sprite: u16(ACTOR.sprite),
      script: u16(ACTOR.script),
      facing: u16(ACTOR.facing) & 3,
      order: u16(ACTOR.order),
      x: u16(ACTOR.x),
      z: u16(ACTOR.z),
      height: (u16(ACTOR.height) << 16) >> 16,
      position: vec(actors, a + ACTOR.position),
    });
  }
  const players = characters.filter((c) => c.uid === PLAYER_ID);
  if (players.length !== 1) return 'odd';
  const [player] = players;
  const playerTask = actors.u32(player.at + ACTOR.task)!;
  if (u32(playerTask + TASK_DATA) !== player.at) return 'odd';
  if (Math.abs(player.position[0] - location[0]) > NEAR || Math.abs(player.position[2] - location[2]) > NEAR) return 'odd';

  const eventAt = at + program.map.event;
  const event = game.u32(eventAt)!;
  return {
    at: running,
    game: at,
    heap: u32(running) & 0xffff,
    event,
    eventAt,
    pressed: u32(program.map.pressed) & 0xffff,
    map,
    busy: event !== 0,
    offGrid: u32(u32(running + program.map.kind)) !== 0,
    manager,
    effects: u32(running + program.map.effects),
    player,
    playerTask,
    characters,
    camera: readCamera(part, vec, u32(running + program.map.camera)),
  };
}

function readCamera(part: (address: number, length: number) => MemoryView | null, vec: (view: MemoryView, at: number) => Vec, at: number): Camera | null {
  const view = part(at, CAMERA.size);
  if (!view) return null;
  const fx = (offset: number) => view.u32(at + offset)! | 0;
  return {
    fovySin: fx(CAMERA.fovySin),
    fovyCos: fx(CAMERA.fovyCos),
    aspect: fx(CAMERA.aspect),
    near: fx(CAMERA.near),
    position: vec(view, at + CAMERA.position),
    target: vec(view, at + CAMERA.target),
    up: vec(view, at + CAMERA.up),
  };
}

const halves = (...values: number[]) => new Uint8Array(Uint16Array.from(values).buffer);
const words = (...values: number[]) => new Uint8Array(Int32Array.from(values).buffer);

/** Da una orden de movimiento a un personaje, como las que da el juego a los suyos. */
export function giveOrder(memory: Memory, region: string, c: MapCharacter, order: number): void {
  memory.write(region, c.at + ACTOR.order, halves(order, 0)); // la orden y, detrás, por qué paso va
  memory.write(region, c.at + ACTOR.more, words((c.more | MORE.ordered) & ~MORE.orderDone));
}

/** Pone a un personaje en ese punto, donde no se anda por casillas, y le mueve las piernas o lo deja quieto. */
export function placeAt(memory: Memory, region: string, c: MapCharacter, position: Vec, facing: number, walking: boolean): void {
  memory.write(region, c.at + ACTOR.position, words(...position));
  memory.write(region, c.at + ACTOR.facing, halves(facing));
  memory.write(region, c.at + ACTOR.step, halves(walking ? STEP.walking : STEP.still));
}

/** Ha terminado lo que se le mandó y admite otra orden. */
export const isIdle = ({ more }: MapCharacter) => !(more & MORE.ordered) || (more & MORE.orderDone) !== 0;

/** Dónde lleva su posición, para el Pokémon de Surf. */
export const positionAddress = (c: MapCharacter) => c.at + ACTOR.position;
/** Su número y, detrás, su zona: para comprobar que sigue siendo él. */
export const idAddress = (c: MapCharacter) => c.at + ACTOR.uid;
