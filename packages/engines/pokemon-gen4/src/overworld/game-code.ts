// Dónde están las funciones de HeartGold/SoulSilver que hacen falta para poner personajes en el mapa (ADR 0028). Se
// buscan por su huella: las primeras instrucciones de cada una, iguales en todas las versiones aunque cambien de sitio.
// Los nombres son los de github.com/pret/pokeheartgold.
import { findAlternative } from '../patterns';
import type { MemoryPart, MemoryView } from '@ss-link/core';
import { CodeFinder } from '@ss-link/system-nds';
import { findFollowerCode, type FollowerCode } from './follower-code';

/** Donde vive el código fijo de HG/SS, que es donde se busca. Lo que se carga y se descarga va después. */
export const CODE_PART: MemoryPart = { address: 0x02000000, length: 0x110000 };

export interface GameCode {
  /** `MapObject_Create(manager, x, z, facing, sprite, movement, map)`: pone un personaje en el mapa. */
  create: number;
  /** `MapObject_Delete(object)`: lo quita. */
  remove: number;
  /** Dirección fija con el puntero al mapa en marcha (`FieldSystem`). */
  fieldPointer: number;
  /** Para el Pokémon que sigue a cada amigo (ADR 0049). Sin él, los amigos se ven igual, sin su Pokémon. */
  follower: FollowerCode | null;
}

const CREATE = [{ print: 'b510 b086 9c08 9400 9c09 9401 9c0a 9402 2400 9403 9404 9405 .... .... b006 bd10', reads: 0 }];
const REMOVE = [{ print: 'b538 1c04 .... .... 1c05 1c20 .... .... 0429 0c09 .... .... 1c20 .... .... bd38', reads: 0 }];
/** `sub_0203E324`: una función corta que lee el puntero del mapa. Su dirección es la constante que usa. */
const FIELD = [{ print: '4804 6800 6840 2800 d101 2000 4770 6940 4770 46c0', reads: 0 }];

/** Dónde está el puntero al mapa en marcha, para quien solo lee: no hacen falta las demás funciones. */
export function findFieldPointer(view: MemoryView): number | null {
  const code = new CodeFinder(view);
  const field = findAlternative(code, FIELD);
  return field && code.pointerAt(field.at + field.reads);
}

/** Null si alguna no aparece exactamente una vez: en esa versión no se toca nada. */
export function findGameCode(view: MemoryView): GameCode | null {
  const code = new CodeFinder(view);
  const [create, remove] = [CREATE, REMOVE].map((print) => findAlternative(code, print)?.at ?? null);
  const field = findAlternative(code, FIELD);
  if (create === null || remove === null || field === null) return null;
  const fieldPointer = code.pointerAt(field.at + field.reads);
  return fieldPointer === null ? null : { create, remove, fieldPointer, follower: findFollowerCode(view) };
}
