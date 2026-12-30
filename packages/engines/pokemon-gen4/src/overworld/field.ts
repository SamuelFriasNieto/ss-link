// El mapa en marcha y sus personajes, tal como los guarda el juego. Los nombres y la forma son los de
// github.com/pret/pokeheartgold (`FieldSystem`, `MapObjectManager`, `LocalMapObject`), iguales en todas las versiones. De un
// programa a otro solo cambian dónde está cada cosa en `FieldSystem`, cuánto ocupa un personaje y si te sigue un Pokémon.
import { game, type FieldProgram } from '../game';
import type { Memory, MemoryView } from '@ss-link/core';
import type { Camera, Vec } from '@ss-link/system-nds';

// Desplazamientos dentro de cada estructura, los comunes a la generación (`game.test.ts` comprueba que lo son).
/** `Camera`: la perspectiva, y desde dónde, hacia dónde y con qué «arriba» mira (`fx32`). */
export const CAMERA = game.camera;
const FEMALE = 1;
const LOCATION = game.location;
const MANAGER = game.manager;
const OBJECT = game.object;
const TASK = game.task;
/** Las coordenadas del mapa número 0, el grande de exteriores, siguen de una zona a la de al lado. */
const OUTDOORS_MATRIX = game.outdoorsMatrix;
const MAX_OBJECTS = game.maxObjects;

export const PLAYER_ID = game.playerId;
/** El número que el juego da a tu Pokémon que sigue. */
export const FOLLOW_MON_ID = game.followMonId;
/** Marcas de un personaje. */
export const FLAG = game.flag;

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
  /** Dónde está esa cámara. */
  cameraAt: number;
  /** Null en un juego en el que no te sigue ninguno. */
  followMon: FollowMon | null;
}

/** `none`: no hay ningún mapa en marcha. `odd`: lo hay, pero no tiene la forma que debe. */
export function readField(
  memory: Memory,
  region: string,
  fieldPointer: number,
  data: Pick<FieldProgram, 'field' | 'object' | 'followMon'>,
): Field | 'none' | 'odd' {
  const { field: FIELD, followMon: FOLLOW_MON } = data;
  const slot = data.object.size;
  const part = (address: number | null | undefined, length: number): MemoryView | null => (address ? memory.read(region, { address, length }) : null);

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
  const objects = part(first, count * slot);
  if (!objects) return 'odd';

  const characters: MapCharacter[] = [];
  for (let i = 0; i < count; i++) {
    const o = first + i * slot;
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
    cameraAt: field.u32(at + FIELD.camera)!,
    followMon: FOLLOW_MON ? readFollowMon(field, at + FIELD.followMon, FOLLOW_MON) : null,
  };
}

function readFollowMon(field: MemoryView, mon: number, FOLLOW_MON: NonNullable<FieldProgram['followMon']>): FollowMon {
  return {
    object: field.u32(mon + FOLLOW_MON.object)!,
    species: field.u32(mon + FOLLOW_MON.species)!,
    female: field.u8(mon + FOLLOW_MON.gender) === FEMALE,
    active: field.u8(mon + FOLLOW_MON.active) !== 0,
    shiny: field.u8(mon + FOLLOW_MON.shiny) !== 0,
    form: field.u16(mon + FOLLOW_MON.form)!,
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
