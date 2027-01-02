// La experiencia de los que no combaten (ADR 0044) y el tope de nivel (ADR 0056), en la función del juego que la reparte
// (`getExp`). Va por pasos: cuenta cuántos lucharon contra el que ha caído y cuántos llevan Repartir Experiencia, y después
// pasa por los seis huecos, uno a uno. Cuatro puntos suyos saltan a un bloque nuestro:
// - `count`: ya los ha contado, y los del objeto quitarían la mitad a los que luchan;
// - `pick`: si a este le toca algo;
// - `amount`: cuánto, antes de lo del objeto, lo del entrenador y lo del intercambio;
// - `clip`: ya está la cantidad, y falta decirla, dar el esfuerzo y entregarla.
// El bloque lee dos datos, la parte y el tope. Con los dos a cero hace lo mismo que el original.
import type { MemoryPiece } from '@ss-link/core';
import { SHARE_BITS, shareFactor } from '@ss-link/family-pokemon';
import { assemble } from '@ss-link/system-nds';

/** En el hueco del final de la ROM, entre los amigos del mapa y el texto instantáneo (`overworld/code.ts`). */
export const CODE_AT = 0x08f0_2000;
/** Los datos, en la RAM que el juego no usa: detrás del buzón de los amigos. Los estados guardados los llevan. */
export const DATA_AT = 0x0203_f080;
/** La parte (0, apagado) y el nivel del tope (null, sin tope), como los lee el código. */
export const dataOf = (percent: number, cap: number | null): Uint8Array => new Uint8Array(Uint32Array.of(shareFactor(percent), cap ?? 0).buffer);

/** Lo que ocupan las dos funciones y su huella (`fingerprint`), iguales en las dos versiones. */
export const PRINTS = { getExp: [0x9a4, 0x9fb6_c29c], getMonData: [0x15c, 0x3a54_0099] } as const;

/** Lo que nombra `getExp` de la RAM: lo comprueba su huella, que lo lleva dentro. */
export const RAM = {
  battlers: 0x0202_4084,
  battleFlags: 0x0202_2fec,
  /** Quién ha caído. */
  fainted: 0x0202_420d,
  /** El puntero a lo que el juego lleva del combate. */
  struct: 0x0202_449c,
  /** Lo que va a ganar este, y lo que toca a cada uno con Repartir Experiencia. */
  gained: 0x0202_41f0,
  shared: 0x0202_4402,
};
/** En `struct`: a qué hueco le toca, cuánto gana cada uno de los que lucharon y quiénes fueron, que se va corriendo un bit por hueco. */
const STRUCT = { slot: 16, each: 80, sent: 83 };
/** Los datos de un Pokémon que se piden a `getMonData`. */
const FIELD = { species: 11, exp: 25, egg: 45, level: 56, hp: 57 };
/** El efecto de Repartir Experiencia. */
const SHARES = 25;
const SPECIES = { size: 28, curve: 19 };
const LEVELS = 101;

/** Desde el principio de `getExp`, dónde se cambia cada punto y por dónde se sigue. En `pick`, según le toque o no. */
const SITES = { count: 0x160, pick: 0x258, amount: 0x33e, clip: 0x3ee } as const;
export const BACK = { count: 0x168, yes: 0x280, no: 0x296, amount: 0x34e, clip: 0x3f8 } as const;

// Ninguna guarda `lr`: la función del juego ya lo ha hecho. r7 y r9 son suyos.
const SOURCE = `
count: ; r5: cuántos lucharon y siguen en pie; r6: cuántos llevan el objeto
  ldr r0, =factor
  ldr r0, [r0]
  cmp r0, #0
  beq countGame
  movs r6, #0
  cmp r5, #0 ; han caído a la vez que el rival: la parte es de todo lo que daba
  bne countGame
  movs r5, #1
countGame:
  ldr r3, =species
  ldr r2, =battlers
  ldr r0, =fainted
  ldrb r1, [r0]
  ldr r4, =countBack
  bx r4

pick: ; r4: lo que hace su objeto
  ldr r5, =struct
  ldr r0, =cap
  ldr r0, [r0]
  cmp r0, #0
  beq pickSent
  movs r1, #${FIELD.level}
  bl monData
  ldr r1, =cap
  ldr r1, [r1]
  cmp r0, r1
  bhs pickNo
pickSent:
  ldr r0, [r5]
  adds r0, #${STRUCT.sent}
  ldrb r0, [r0]
  lsls r0, r0, #31
  bne pickYes
  ldr r0, =factor
  ldr r0, [r0]
  cmp r0, #0
  bne pickTeam
  cmp r4, #${SHARES}
  beq pickYes
  b pickNo
pickTeam:
  movs r1, #${FIELD.species}
  bl monData
  cmp r0, #0
  beq pickNo
  movs r1, #${FIELD.hp}
  bl monData
  cmp r0, #0
  beq pickNo
  movs r1, #${FIELD.egg}
  bl monData
  cmp r0, #0
  bne pickNo
pickYes:
  ldr r0, =pickYesBack
  bx r0
pickNo:
  ldr r0, =pickNoBack
  bx r0

amount: ; r4: lo que hace su objeto; en gained, lo que gana por luchar
  ldr r0, =factor
  ldr r0, [r0]
  cmp r0, #0
  beq amountGame
  ldr r1, =struct
  ldr r1, [r1]
  movs r2, #${STRUCT.sent}
  ldrb r2, [r1, r2]
  lsls r2, r2, #31
  bne amountDone
  movs r2, #${STRUCT.each}
  ldrh r1, [r1, r2]
  muls r0, r1
  lsrs r0, r0, #${SHARE_BITS}
  bne amountPut
  movs r0, #1
amountPut:
  ldr r1, =gained
  str r0, [r1]
  b amountDone
amountGame:
  cmp r4, #${SHARES}
  bne amountDone
  ldr r0, =shared
  ldrh r0, [r0]
  ldr r1, =gained
  ldr r2, [r1]
  adds r0, r0, r2
  str r0, [r1]
amountDone:
  ldr r0, =amountBack
  bx r0

clip: ; en gained, lo que va a ganar
  ldr r0, =cap
  ldr r0, [r0]
  cmp r0, #0
  beq clipDone
  ldr r5, =struct
  movs r1, #${FIELD.species}
  bl monData
  movs r1, #${SPECIES.size}
  muls r0, r1
  ldr r1, =species
  adds r0, r0, r1
  ldrb r4, [r0, #${SPECIES.curve}]
  movs r0, #${LEVELS}
  muls r4, r0
  ldr r0, =cap
  ldr r0, [r0]
  adds r4, r4, r0
  lsls r4, r4, #2
  ldr r0, =curves
  ldr r4, [r4, r0]
  movs r1, #${FIELD.exp}
  bl monData
  subs r4, r4, r0 ; lo que falta para el tope
  ldr r1, =gained
  ldr r0, [r1]
  cmp r0, r4
  bls clipDone
  str r4, [r1]
clipDone:
  ldr r0, =battleFlags ; si es doble
  ldr r1, [r0]
  lsls r1, r1, #31
  lsrs r1, r1, #31
  ldr r0, =clipBack
  bx r0

monData: ; r5: el puntero; r1: el dato
  ldr r0, [r5]
  ldrb r0, [r0, #${STRUCT.slot}]
  movs r2, #100
  muls r0, r2
  ldr r2, =party
  adds r0, r0, r2
  movs r2, #0
  ldr r3, =getMonData
  bx r3
`;

export interface ExpPlaces {
  getExp: number;
  getMonData: number;
  /** Las dos tablas de la ROM: los datos de las especies y la experiencia de cada nivel. */
  species: number;
  curves: number;
  party: number;
}

const halves = (...values: number[]) => new Uint8Array(Uint16Array.from(values).buffer);
/** `ldr r3, [pc]; bx r3` y adónde. Entre medias de dos constantes sobra una instrucción. */
const jump = (at: number, to: number) => (at % 4 ? halves(0x4b01, 0x4718, 0x46c0, to & 0xffff, to >>> 16) : halves(0x4b00, 0x4718, to & 0xffff, to >>> 16));

export function buildExp({ getExp, getMonData, species, curves, party }: ExpPlaces) {
  const back = Object.fromEntries(Object.entries(BACK).map(([name, at]) => [name, (getExp + at) | 1])) as Record<keyof typeof BACK, number>;
  const { bytes, labels } = assemble(SOURCE, CODE_AT, {
    factor: DATA_AT,
    cap: DATA_AT + 4,
    species,
    curves,
    party,
    ...RAM,
    getMonData: getMonData | 1,
    countBack: back.count,
    pickYesBack: back.yes,
    pickNoBack: back.no,
    amountBack: back.amount,
    clipBack: back.clip,
  });
  const at = labels as Record<keyof typeof SITES, number>;
  const hooks = (Object.keys(SITES) as (keyof typeof SITES)[]).map((name): MemoryPiece => ({
    address: getExp + SITES[name],
    bytes: jump(getExp + SITES[name], at[name] | 1),
  }));
  return { bytes, labels: at, hooks };
}
