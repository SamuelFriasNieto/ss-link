// El mapa en marcha y sus personajes, tal como los guarda el juego. Los nombres y la forma son los de
// github.com/pret/pokeheartgold (`FieldSystem`, `MapObjectManager`, `LocalMapObject`), iguales en todas las versiones.
import type { Memory, MemoryView } from '@ss-link/core';
import type { Camera, Vec } from './screen';

/** Desplazamientos dentro de cada estructura. */
const FIELD = { size: 0x100, taskman: 0x10, location: 0x20, camera: 0x24, matrix: 0x30, objects: 0x3c, running: 0x6c, followMon: 0xe4 };
/** `Camera`: la perspectiva, y desde dónde, hacia dónde y con qué «arriba» mira (`fx32`). */
const CAMERA = { size: 0x38, fovySin: 0, fovyCos: 4, aspect: 8, near: 12, position: 0x14, target: 0x20, up: 0x2c };
/** `FollowMon`, dentro de `FieldSystem`: tu Pokémon que sigue. */
const FOLLOW_MON = { object: 0, species: 0x10, gender: 0x14, active: 0x16, shiny: 0x17, form: 0x18 };
const FEMALE = 1;
const LOCATION = { size: 16, map: 0, x: 8, z: 12 };
const MANAGER = { size: 0x128, count: 4, objects: 0x124 };
const OBJECT = { size: 300, flags: 0, id: 8, map: 12, sprite: 16, facing: 40, param: 0x38, x: 100, z: 108, position: 0x70, order: 0xa4, step: 0xa8, task: 0xb0 };
const TASK = { size: 28, data: 16 };
/** Las coordenadas del mapa número 0, el grande de exteriores, siguen de una zona a la de al lado. */
const OUTDOORS_MATRIX = 0;
const MAX_OBJECTS = 64;

export const PLAYER_ID = 255;
/** El número que el juego da a tu Pokémon que sigue. */
export const FOLLOW_MON_ID = 253;
/** Marcas de un personaje. */
export const FLAG = { active: 1, stepping: 1 << 1, ordered: 1 << 4, orderDone: 1 << 5, paused: 1 << 6, hidden: 1 << 9, noCollision: 1 << 18 };

/** Un personaje del mapa. */
export interface MapCharacter {
  at: number;
  flags: number;
  id: number;
  sprite: number;
  /** 0 arriba, 1 abajo, 2 izquierda, 3 derecha. */
  facing: number;
  x: number;
  z: number;
  /** La última orden de movimiento. */
  order: number;
  /** Dónde está en el mapa 3D, a la altura de sus pies (`fx32`). Avanza poco a poco al andar. */
  position: Vec;
  /** Sus tres datos libres. En un Pokémon que sigue: especie, tamaño y, en el bit 0 del último, variocolor. */
  param: [number, number, number];
}

/** Tu Pokémon que sigue, tal como lo apunta el juego. */
export interface FollowMon {
  /** Su personaje, o 0. */
  object: number;
  species: number;
  female: boolean;
  active: boolean;
  shiny: boolean;
  form: number;
}

export interface Field {
  at: number;
  map: number;
  outdoors: boolean;
  /** Hay una tarea del mapa en marcha: un menú, un diálogo, una puerta, un combate que empieza… */
  busy: boolean;
  /** Esa tarea, o 0. */
  task: number;
  /** El gestor de personajes del juego. */
  manager: number;
  player: MapCharacter;
  /** La tarea que mueve al protagonista en cada fotograma. */
  playerTask: number;
  /** Dónde dice el mapa que está el jugador. */
  location: { x: number; z: number };
  characters: MapCharacter[];
  /** La cámara con la que se dibuja el mapa, o null si no cuadra. */
  camera: Camera | null;
  followMon: FollowMon;
}

/** `none`: no hay ningún mapa en marcha. `odd`: lo hay, pero no tiene la forma que debe. */
export function readField(memory: Memory, region: string, fieldPointer: number): Field | 'none' | 'odd' {
  const part = (address: number | null | undefined, length: number): MemoryView | null =>
    address ? memory.read(region, { address, length }) : null;

  const at = part(fieldPointer, 4)?.u32(fieldPointer);
  const field = part(at, FIELD.size);
  if (!at) return 'none';
  if (!field) return 'odd';
  if (!field.u32(at + FIELD.running)) return 'none';

  const locationAt = field.u32(at + FIELD.location)!;
  const matrixAt = field.u32(at + FIELD.matrix)!;
  const manager = field.u32(at + FIELD.objects)!;
  const location = part(locationAt, LOCATION.size);
  const matrix = part(matrixAt, 4);
  const header = part(manager, MANAGER.size);
  if (!location || !matrix || !header) return 'odd';

  const count = header.u32(manager + MANAGER.count)!;
  const first = header.u32(manager + MANAGER.objects)!;
  if (count < 1 || count > MAX_OBJECTS) return 'odd';
  const objects = part(first, count * OBJECT.size);
  if (!objects) return 'odd';

  const characters: MapCharacter[] = [];
  for (let i = 0; i < count; i++) {
    const o = first + i * OBJECT.size;
    const u32 = (offset: number) => objects.u32(o + offset)!;
    if (!(u32(OBJECT.flags) & FLAG.active)) continue;
    characters.push({
      at: o,
      flags: u32(OBJECT.flags),
      id: u32(OBJECT.id),
      sprite: u32(OBJECT.sprite),
      facing: u32(OBJECT.facing) & 3,
      x: u32(OBJECT.x) | 0,
      z: u32(OBJECT.z) | 0,
      order: u32(OBJECT.order),
      position: [u32(OBJECT.position) | 0, u32(OBJECT.position + 4) | 0, u32(OBJECT.position + 8) | 0],
      param: [u32(OBJECT.param), u32(OBJECT.param + 4), u32(OBJECT.param + 8)],
    });
  }
  const players = characters.filter((c) => c.id === PLAYER_ID);
  if (players.length !== 1) return 'odd';
  const [player] = players;
  const playerTask = objects.u32(player.at + OBJECT.task)!;
  if (part(playerTask, TASK.size)?.u32(playerTask + TASK.data) !== player.at) return 'odd';

  const task = field.u32(at + FIELD.taskman)!;
  const mon = at + FIELD.followMon;
  return {
    at,
    map: location.u32(locationAt + LOCATION.map)!,
    outdoors: matrix.u8(matrixAt + 2) === OUTDOORS_MATRIX,
    busy: task !== 0,
    task,
    manager,
    player,
    playerTask,
    location: { x: location.u32(locationAt + LOCATION.x)! | 0, z: location.u32(locationAt + LOCATION.z)! | 0 },
    characters,
    camera: readCamera(part, field.u32(at + FIELD.camera)!),
    followMon: {
      object: field.u32(mon + FOLLOW_MON.object)!,
      species: field.u32(mon + FOLLOW_MON.species)!,
      female: field.u8(mon + FOLLOW_MON.gender) === FEMALE,
      active: field.u8(mon + FOLLOW_MON.active) !== 0,
      shiny: field.u8(mon + FOLLOW_MON.shiny) !== 0,
      form: field.u16(mon + FOLLOW_MON.form)!,
    },
  };
}

function readCamera(part: (address: number, length: number) => MemoryView | null, at: number): Camera | null {
  const view = at ? part(at, CAMERA.size) : null;
  if (!view) return null;
  const fx = (offset: number) => view.u32(at + offset)! | 0;
  const vec = (offset: number): Vec => [fx(offset), fx(offset + 4), fx(offset + 8)];
  return {
    fovySin: fx(CAMERA.fovySin),
    fovyCos: fx(CAMERA.fovyCos),
    aspect: fx(CAMERA.aspect),
    near: fx(CAMERA.near),
    position: vec(CAMERA.position),
    target: vec(CAMERA.target),
    up: vec(CAMERA.up),
  };
}

/** Da una orden de movimiento a un personaje, como las que da el juego a los suyos. */
export function giveOrder(memory: Memory, region: string, c: MapCharacter, order: number): void {
  const write = (address: number, ...values: number[]) => memory.write(region, address, new Uint8Array(Uint32Array.from(values).buffer));
  write(c.at + OBJECT.order, order, 0); // la orden y, detrás, por qué paso va
  write(c.at + OBJECT.flags, (c.flags | FLAG.ordered) & ~FLAG.orderDone);
}

export function setFlags(memory: Memory, region: string, c: MapCharacter, flags: number): void {
  memory.write(region, c.at + OBJECT.flags, new Uint8Array(Uint32Array.of(flags).buffer));
}

/** Donde está su número, para comprobar que sigue siendo él. */
export const idAddress = (c: MapCharacter) => c.at + OBJECT.id;

/** Ha terminado lo que se le mandó y admite otra orden. */
export const isIdle = ({ flags }: MapCharacter) => !(flags & FLAG.stepping) && (!(flags & FLAG.ordered) || (flags & FLAG.orderDone) !== 0);
