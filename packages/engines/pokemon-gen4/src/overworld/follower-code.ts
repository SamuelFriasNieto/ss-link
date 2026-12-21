// Lo que hace falta del juego para poner en el mapa el Pokémon que sigue a un amigo (ADR 0049), buscado por su huella como
// el resto (ADR 0028). Los nombres son los de github.com/pret/pokeheartgold (`src/follow_mon.c`).
import type { MemoryView } from '@ss-link/core';
import { CodeFinder, fingerprint } from '@ss-link/system-nds';

export interface FollowerCode {
  /** `FollowMon_SetObjectParams(object, species, form, shiny)`: especie, tamaño y variocolor. Solo toca a ese personaje. */
  setParams: number;
  /**
   * `sub_0205E3AC(object, sprite)`: deshace el dibujo de un personaje y lo prepara de nuevo, con su número y sus datos de
   * ese momento. Al crearlo con el mapa en marcha, el juego lo prepara en el acto, con el número 0 y sin datos.
   */
  redraw: number;
  /** Como `FollowMon_GetSpriteID`: el dibujo de un Pokémon en el mapa. */
  sprite(species: number, form: number, female: boolean): number;
}

/** `FollowMon_GetSpriteID`, con sus tres saltos a las funciones que leen las tablas. */
const GET_SPRITE = fingerprint(
  'b5f8 1c05 1c0e 1c17 2d00 dd02 4910 428d dd02 246b 00a4 e019 .... .... 216b 0089 1844 1c28 .... .... 2800 d003 2f01 d108 1c64 e006 1c28 .... .... 4286 dd00 2600 19a4 4804 4284 dd01 246b 00a4 1c20 bdf8',
);
const CALLS = { offset: 0x18, female: 0x24, forms: 0x36 };
/** `SpeciesToOverworldModelIndexOffset`: la tabla, por especie. */
const OFFSET = fingerprint('0041 4801 5a40 4770');
/** `OverworldModelLookupFormCount` y `…HasFemaleForm`: la tabla, por especie menos uno. */
const COUNT = fingerprint('b508 2800 dd02 4906 4288 dd03 .... .... 2000 e000 1e40 0041 4802 5a40 bd08');
const TABLE_LOAD = { offset: 2, count: 0x18 };
const SET_PARAMS = fingerprint('b570 1c0c 1c05 1c16 1c19 .... .... 1c28 1c21 1c32 .... .... 1c28 1c21 2200 .... .... bd70');
const REDRAW = fingerprint('b538 1c05 1c0c .... .... 2801 d102 1c28 .... .... 1c28 1c21 .... .... bd38');

/** `SPRITE_FOLLOWER_MON_BULBASAUR` y `…_ARCEUS_DARK`: los dibujos de los Pokémon en el mapa. */
const FIRST_SPRITE = 428;
const LAST_SPRITE = 993;
const SPECIES = 493;

const matches = (view: MemoryView, at: number, print: readonly (number | null)[]) => print.every((h, i) => h === null || view.u16(at + i * 2) === h);

/** Null si algo no aparece exactamente una vez o no tiene la forma esperada: entonces no se pone ningún Pokémon. */
export function findFollowerCode(view: MemoryView): FollowerCode | null {
  const code = new CodeFinder(view);
  const [getSprite, setParams, redraw] = [GET_SPRITE, SET_PARAMS, REDRAW].map((print) => code.only(print));
  if (getSprite === null || setParams === null || redraw === null) return null;
  const table = (call: number, print: typeof OFFSET, load: number) => {
    const at = code.callAt(getSprite + call);
    return at !== null && matches(view, at, print) ? code.pointerAt(at + load) : null;
  };
  const offsets = table(CALLS.offset, OFFSET, TABLE_LOAD.offset);
  const female = table(CALLS.female, COUNT, TABLE_LOAD.count);
  const forms = table(CALLS.forms, COUNT, TABLE_LOAD.count);
  if (offsets === null || female === null || forms === null) return null;
  const read = (at: number, count: number) => Array.from({ length: count }, (_, i) => view.u16(at + i * 2));
  const [offset, hasFemale, formCount] = [read(offsets, SPECIES + 1), read(female, SPECIES), read(forms, SPECIES)];
  if ([...offset, ...hasFemale, ...formCount].some((v) => v === null)) return null;

  return {
    setParams,
    redraw,
    sprite(species, form, isFemale) {
      if (!Number.isInteger(species) || species < 1 || species > SPECIES) return FIRST_SPRITE;
      let sprite = FIRST_SPRITE + offset[species]!;
      if (hasFemale[species - 1]) sprite += isFemale ? 1 : 0;
      else sprite += form > formCount[species - 1]! || form < 0 ? 0 : form;
      return sprite > LAST_SPRITE ? FIRST_SPRITE : sprite;
    },
  };
}
