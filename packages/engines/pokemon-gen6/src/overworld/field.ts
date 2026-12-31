// El mapa en marcha y sus personajes, leídos de la memoria (`program.map`).
import type { ActorLook } from '@ss-link/family-pokemon';
import type { Vec3 } from '@ss-link/system-3ds';
import { program } from '../game';
import { bytes, type Game, modules, playerCopy } from '../readers';
import { type Outfit, readOutfit } from './outfit';

const { player: PLAYER, controller: CONTROLLER, event: EVENT, map: MAP } = program;
const C = MAP.character;

export interface MapCharacter {
  at: number;
  id: number;
  /** El número y la zona, juntos: con ello se sabe si ese hueco sigue siendo el mismo personaje. */
  tag: number;
  model: number;
  /** Cómo se mueve, y lo lejos que ve al jugador. */
  movement: number;
  sight: number;
  /** Ya está montado: antes no se le puede mover. */
  ready: boolean;
  unsaved: boolean;
  /** Le falta su modelo: no se dibuja. */
  bare: boolean;
  /** El conjunto que lleva, si es de los que se visten y sus piezas no son las del jugador. */
  worn: Outfit | null;
  position: Vec3;
  /** Lo que lleva de cómo está puesto, para devolvérselo con otra posición. */
  transform: Uint8Array;
  facing: number;
  action: number;
  finished: boolean;
}

export interface Field {
  map: number;
  /** Hay un evento en marcha: el jugador no puede moverse. */
  busy: boolean;
  /** Quien lleva los eventos, y el que hay en marcha (0 si ninguno). */
  events: number;
  event: number;
  /** Se está pulsando la A; null si no se puede saber. */
  pressingA: boolean | null;
  /** El jugador va por un raíl, como en las calles de Luminalia. */
  onRails: boolean;
  manager: number;
  /** Quien lleva los modelos y la ropa. */
  system: number;
  /** Cuántos huecos hay libres para otro personaje. */
  free: number;
  characters: MapCharacter[];
  player: {
    position: Vec3;
    facing: number;
    /** Hacia dónde mira en el mapa: X y Z, de largo 1. */
    heading: readonly [number, number];
    look: ActorLook | null;
    running: boolean;
    form: number;
  };
  /** La matriz con la que se dibuja el mapa. */
  camera: Float32Array | null;
}

const viewOf = (raw: Uint8Array | null) => raw && new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
const vector = (view: DataView, at: number): Vec3 => [view.getFloat32(at, true), view.getFloat32(at + 4, true), view.getFloat32(at + 8, true)];
/** Los lados a los que se puede mirar, por su número: X y Z en el mapa. Los cuatro últimos, en diagonal. */
export const WAYS = [
  [0, -1],
  [0, 1],
  [-1, 0],
  [1, 0],
  [-1, -1],
  [1, -1],
  [-1, 1],
  [1, 1],
] as const;
/** Más huecos de los que hay en X e Y (32): si dice más, no es el gestor. */
const MAX_SLOTS = 64;
/** Lo que se lee del gestor. */
const HEAD_SIZE = program.dress.system + 4;

/** Hacia dónde mira en el mapa. `down`: por un raíl, dónde queda su «abajo». */
function headingOf(facing: number, down: readonly [number, number] | null): readonly [number, number] {
  const [x, z] = WAYS[facing] ?? WAYS[1];
  const [dx, dz] = down ? [x * down[1] + z * down[0], z * down[1] - x * down[0]] : [x, z];
  const length = Math.hypot(dx, dz);
  return Number.isFinite(length) && length > 0 ? [dx / length, dz / length] : WAYS[1];
}

/** Null: no hay mapa, o el jugador aún no está puesto en él. */
export function readField(game: Game): Field | null {
  const at = modules(game).get(program.fieldModule);
  const copy = at === undefined ? null : playerCopy(game, at);
  if (!copy) return null;
  const position = vector(copy.view, PLAYER.position);
  // Al volver de un combate está todo a cero, y en las calles de Luminalia puede quedarse en la esquina (#445).
  if (!position.every(Number.isFinite) || position[0] < program.tile || position[2] < program.tile) return null;

  const controller = viewOf(bytes(game, copy.controller, CONTROLLER.form + 1));
  const manager = controller?.getUint32(CONTROLLER.manager, true);
  const head = manager ? viewOf(bytes(game, manager, HEAD_SIZE)) : null;
  if (!controller || !manager || !head) return null;
  const [slots, count] = [head.getUint32(MAP.slots, true), head.getUint16(MAP.slotCount, true)];
  const pool = slots && count > 0 && count <= MAX_SLOTS ? viewOf(bytes(game, slots, count * C.size)) : null;
  if (!pool) return null;

  const characters: MapCharacter[] = [];
  let look: ActorLook | null = null;
  /** Por un raíl, su «abajo» en el mapa. */
  let down: [number, number] | null = null;
  for (let i = 0; i < count; i++) {
    const [o, address] = [i * C.size, slots + i * C.size];
    const status = pool.getUint32(o + C.status, true);
    if (!(status & C.used)) continue;
    const model = pool.getUint16(o + C.model, true);
    if (address === copy.character) {
      look = MAP.looks[model] ?? null;
      if (status & C.onRails) down = [pool.getFloat32(o + C.transform + C.railX, true), pool.getFloat32(o + C.transform + C.railZ, true)];
    }
    const more = pool.getUint32(o + C.more, true);
    characters.push({
      at: address,
      id: pool.getUint16(o + C.id, true),
      tag: pool.getUint32(o + C.id, true),
      model,
      movement: pool.getUint16(o + C.movement, true),
      sight: pool.getUint16(o + C.sight, true),
      ready: (status & C.ready) !== 0,
      unsaved: (more & C.unsaved) !== 0,
      bare: pool.getUint32(o + C.drawing, true) === 0,
      worn: MAP.looks[model] ? readOutfit(game, new DataView(pool.buffer, pool.byteOffset + o + C.worn, program.dress.outfit.size)) : null,
      position: vector(pool, o + C.transform + C.position),
      transform: new Uint8Array(pool.buffer, pool.byteOffset + o + C.transform, C.transformSize),
      facing: pool.getUint16(o + C.facing, true),
      action: pool.getUint16(o + C.action, true),
      finished: pool.getUint32(o + C.actionState, true) === C.finished,
    });
  }

  // Sin poder leerlo, mejor creer que lo hay: entonces no se crea a nadie.
  const events = copy.view.getUint32(PLAYER.event, true);
  const event = events ? viewOf(bytes(game, events, EVENT.next + 4)) : null;
  const camera = head.getUint32(MAP.camera, true);
  const pad = viewOf(bytes(game, program.pad.at, 4));
  const facing = copy.view.getUint16(PLAYER.facing, true);
  const matrix = camera ? viewOf(bytes(game, camera + MAP.matrix, 64)) : null;
  return {
    map: copy.view.getUint16(PLAYER.map, true),
    busy: !event || event.getUint32(0, true) !== 0 || event.getUint32(EVENT.next, true) !== 0,
    events,
    event: event?.getUint32(0, true) ?? 0,
    pressingA: pad && (pad.getUint32(0, true) & program.pad.a) !== 0,
    onRails: down !== null,
    manager,
    system: head.getUint32(program.dress.system, true),
    free: count - characters.length,
    characters,
    player: {
      position,
      facing,
      heading: headingOf(facing, down),
      look,
      running: (controller.getUint32(CONTROLLER.flags, true) & CONTROLLER.running) !== 0,
      form: controller.getUint8(CONTROLLER.form),
    },
    camera: matrix && Float32Array.from({ length: 16 }, (_, i) => matrix.getFloat32(i * 4, true)),
  };
}
