import { type Memory, type MemoryPart, MemoryView } from '@ss-link/core';
import { rawPk6 } from '@ss-link/family-pokemon/testing';
import { loadVersions } from '../versions';

const MAIN = { name: 'main', base: 0x0010_0000, size: 0x3ff0_0000 };
/** X, y con él Y: los dos juegos llevan las mismas direcciones. Y Rubí Omega. */
export const XY = loadVersions().find((v) => v.id === 'x-eu')!;
export const ORAS = loadVersions().find((v) => v.id === 'omega-ruby-eu')!;
/** Dónde va en cada programa lo que no va en el mismo sitio. Está aquí otra vez a propósito: un número mal puesto en el motor falla. */
const LAYOUT = {
  xy: { place: 0x7e4, vars: 0x1314c, flags: 0x1343c, gender: 0x129b5, language: 0x129dd, hidden: 151 },
  oras: { place: 0x7cc, vars: 0x13144, flags: 0x13434, gender: 0x129ad, language: 0x129d5, hidden: 171 },
};

const LIST = 0x012b_6000;
const HOLDER = 0x08c6_1a78;
const CONTEXT = 0x08c6_705c;
export const GAME_DATA = 0x08c6_727c;
const PARTY = 0x08ce_1c5c;
const MONS = 0x08ce_1ca8;
const FIELD_DATA = 0x0818_20f0;
export const CONTROLLER = 0x084b_fc14;
const PLAYER = 0x08d0_591c;

export interface Place {
  map: number;
  x: number;
  y: number;
}

/** La memoria de X e Y, o la de Rubí Omega, como se vio en el juego: zonas sueltas, y null si se pide algo que no está en uso. */
export class FakeGame {
  protected readonly pages = new Map<number, Uint8Array>();
  /** Cuántas veces se ha pedido la región entera: en la 3DS no la hay (ADR 0074). */
  whole = 0;
  /** La copia de cómo está el jugador. */
  protected readonly snapshot: number;
  private readonly layout: (typeof LAYOUT)['xy'];

  /** Como en el mapa, con un equipo. */
  constructor(readonly version = XY) {
    this.layout = LAYOUT[version.programId];
    this.snapshot = FIELD_DATA + this.layout.place;
    this.w32(version.modulesPointer, LIST);
    this.w32(version.gamePointer, HOLDER);
    this.w32(HOLDER + 0x1c, CONTEXT);
    this.w32(CONTEXT, GAME_DATA);
    this.w32(GAME_DATA, version.gameDataClass);
    this.w32(CONTEXT + 0x14, PARTY);
    this.party([rawPk6()]);
    this.language(7);
    this.put(GAME_DATA + this.layout.vars, new Uint8Array(0x2f0));
    this.put(GAME_DATA + this.layout.flags, new Uint8Array(0x1a0));
    // Los ocultos, que están en el programa: ninguno en los mapas de las pruebas.
    if (version.hiddenItems !== null)
      this.put(version.hiddenItems, Array.from({ length: this.layout.hidden }, (_, i) => [i, 0, i + 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 128, 0]).flat());
    this.modules('DllField');
    this.place({ map: 259, x: 459, y: 467 });
  }

  put(address: number, bytes: ArrayLike<number>) {
    for (let i = 0; i < bytes.length; i++) {
      const page = (address + i) >>> 12;
      if (!this.pages.has(page)) this.pages.set(page, new Uint8Array(0x1000));
      this.pages.get(page)![(address + i) & 0xfff] = bytes[i];
    }
  }

  w32 = (address: number, value: number) => this.put(address, new Uint8Array(new Uint32Array([value]).buffer));
  f32 = (address: number, value: number) => this.put(address, new Uint8Array(new Float32Array([value]).buffer));

  /** El equipo: cada Pokémon en su objeto, con los datos de combate en otro sitio. */
  party(mons: readonly Uint8Array[]) {
    mons.forEach((mon, i) => {
      const at = MONS + i * 0x1e4;
      this.w32(PARTY + i * 4, at);
      this.w32(at, this.version.pokemonClass);
      this.w32(at + 4, at + 0x40);
      this.w32(at + 8, at + 0x198);
      this.put(at + 0x40, mon.subarray(0, 232));
      this.put(at + 0x198, mon.subarray(232));
    });
    this.count(mons.length);
  }

  count = (n: number) => this.w32(PARTY + 0x18, n);

  /** El idioma de la partida; 7 es español. */
  language = (n: number) => this.put(GAME_DATA + this.layout.language, [n]);

  /** La partida es de una chica. */
  girl = () => this.put(GAME_DATA + this.layout.gender, [1]);

  /** Una variable de la partida: la primera es la 16384. */
  variable = (id: number, value: number) => this.put(GAME_DATA + this.layout.vars + 2 * (id - 16384), [value & 0xff, value >> 8]);

  /** Una marca de la partida, puesta. */
  flag(n: number) {
    const at = GAME_DATA + this.layout.flags + (n >> 3);
    this.put(at, [(this.pages.get(at >>> 12)?.[at & 0xfff] ?? 0) | (1 << (n & 7))]);
  }

  /** Las piezas del programa que hay cargadas, en una lista enlazada que empieza por la fija. */
  modules(...names: string[]) {
    let previous = LIST;
    names.forEach((name, i) => {
      const at = 0x006a_5000 + i * 0x2000;
      this.w32(previous + 0x88, at);
      this.w32(at + 0x84, at + 0x200);
      this.put(
        at + 0x200,
        [...`${name}\0`].map((c) => c.charCodeAt(0)),
      );
      this.w32(at + 0xc8, at + 0x300);
      this.w32(at + 0x300 + 2 * 12, FIELD_DATA);
      previous = at;
    });
    this.w32(previous + 0x88, 0);
  }

  /** El jugador, en el centro de su casilla. */
  place({ map, x, y }: Place) {
    this.w32(this.snapshot + 0x14, CONTROLLER);
    this.w32(CONTROLLER + 0x0c, PLAYER);
    this.w32(PLAYER, this.version.characterClass);
    this.w32(this.snapshot + 0x18, map);
    [x * 18 + 9, 147, y * 18 + 9].forEach((v, i) => this.f32(this.snapshot + 0x38 + i * 4, v));
  }

  /** Al volver de un combate, el mapa está cargado y la posición aún no. */
  blankPlace = () => this.put(this.snapshot + 0x18, new Uint8Array(0x30));

  /** El cuelgue de Luminalia (#445): el mapa está puesto y el jugador se queda en su esquina. */
  lostPlace(map: number) {
    this.place({ map, x: 0, y: 0 });
    [0, 0.5, 0].forEach((v, i) => this.f32(this.snapshot + 0x38 + i * 4, v));
  }

  /** Al cruzar una puerta, el personaje deja de existir un momento. */
  noPlayer = () => this.w32(this.snapshot + 0x14, 0);

  /** Un reinicio de la consola. */
  reset() {
    this.w32(this.version.gamePointer, 0);
    this.w32(this.version.modulesPointer, 0);
  }

  otherProgram = () => this.w32(GAME_DATA, 0x1234_5678);

  /** Si esas direcciones están en uso. */
  protected used = (address: number, length: number) =>
    Array.from({ length: ((address + length - 1) >>> 12) - (address >>> 12) + 1 }, (_, i) => (address >>> 12) + i).every((page) => this.pages.has(page));
  protected drop = (address: number) => void this.pages.delete(address >>> 12);

  memory = {
    regions: () => [MAIN],
    read: (_: string, part?: MemoryPart) => {
      if (!part) return (this.whole++, null);
      const bytes = new Uint8Array(part.length);
      for (let i = 0; i < part.length;) {
        const page = this.pages.get((part.address + i) >>> 12);
        if (!page) return null;
        const rest = page.subarray((part.address + i) & 0xfff);
        bytes.set(rest.subarray(0, part.length - i), i);
        i += rest.length;
      }
      return new MemoryView({ name: 'main', base: part.address, size: part.length }, bytes);
    },
    write: () => false,
    writeCode: () => false,
    checkpoint: () => null,
  } as Memory;
}
