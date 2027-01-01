// Cambiar un Pokémon del equipo por el de otro jugador (ADR 0082) en Blanco y Negro: el juego se para en el mapa con un evento
// nuestro (`code.ts`). Lo demás, en `GameTrade` de la familia.
import type { Memory } from '@ss-link/core';
import { decodePartyPk5, decodeText5, encodeText5, GameTrade, isSoundPk5, PK5_PARTY_SIZE } from '@ss-link/family-pokemon';
import type { GameCaller, Overlay } from '@ss-link/system-nds';
import { program } from '../game';
import type { Field } from '../overworld/field';
import { placeOf } from '../rematch/rematch';
import type { Texts } from '../texts';
import { AT, BLOCK_SIZE, BOX, BOX_WORDS, findTradeCode, MARK, PROFILE_SIZE, STEP, type TradeCode, tradeBlock } from './code';

const PARTY = { count: 4, mons: 8 };
/** Las cartas: lo escrito viaja en otra parte del Pokémon que no se puede comprobar. */
const MAIL = { from: 137, to: 148 };
/** Con los otros juegos de la generación, cuando los haya: cada uno rechaza lo que no conoce. */
const RULES = 'gen5';
/** Shaymin, que en la forma del cielo vuelve a la de tierra al cambiar de dueño. */
const SHAYMIN = { species: 492, sky: 1 };
/** Los primeros bytes del evento del juego, que dicen si su trozo está cargado. */
const HEAD = 16;

/** Lo que existe en este juego. */
export interface TradeRules {
  items(item: number): boolean;
  /** Cuántas formas tiene. */
  forms(species: number): number;
}

export interface GameTradeDeps {
  texts: Texts;
  memory: Memory;
  region: string;
  /** El mapa en marcha. */
  field(): Field | null;
  caller: Pick<GameCaller, 'start' | 'running'>;
  /** Dónde están el equipo y la ficha del jugador en la partida. */
  save(): { party: number; profile: number } | null;
  /** De esta ROM: el código fijo y el trozo del mapa que lleva los intercambios con un personaje. */
  code(): Promise<{ fixed: Overlay; overlay: Overlay } | null>;
  rules(): Promise<TradeRules | null>;
  /** Un combate en pareja o un reto en marcha o esperando. */
  occupied(): boolean;
}

export function gameTrade({ texts: t, memory, region, field, caller, save, code, rules, occupied }: GameTradeDeps): GameTrade {
  /** Lo leído de la ROM: sin leer aún, o null si en esta versión no se puede. */
  let rom: { code: TradeCode; head: Uint8Array; rules: TradeRules } | null | undefined;
  /** La función del bloque que lo pone en marcha. */
  let start = 0;
  Promise.all([code(), rules()]).then(
    ([parts, known]) => {
      const found = parts && findTradeCode(parts.fixed, parts.overlay);
      const from = found ? found.tradeEvent - parts!.overlay.base : 0;
      rom = found && known ? { code: found, head: parts!.overlay.code.slice(from, from + HEAD), rules: known } : null;
    },
    () => (rom = null),
  );
  const read = (address: number, length: number) => memory.read(region, { address, length });
  const u32 = (address: number) => read(address, 4)?.u32(address) ?? 0;
  const { profile } = program.story;

  /** El juego no guarda sobre la partida de otro: lo dicen los dos primeros bytes de lo que lleva la partida. */
  const isOtherSave = (game: number) => {
    const control = u32(u32(game + program.data));
    return control !== 0 && (u32(control) & 0xffff) === 0x0101;
  };

  return new GameTrade({
    rules: RULES,
    format: 'pk5',
    texts: t,
    memory,
    region,
    mon: { size: PK5_PARTY_SIZE, decode: decodePartyPk5, isSound: isSoundPk5 },
    save() {
      const at = save();
      return at && { count: at.party + PARTY.count, mons: at.party + PARTY.mons, profile: at.profile };
    },
    profile: {
      size: PROFILE_SIZE,
      name: 0,
      nameChars: profile.nameChars,
      id: profile.trainerId - profile.name,
      gender: profile.gender - profile.name,
      decode: decodeText5,
      encode: encodeText5,
    },
    busy() {
      const now = field();
      if (!now || now.busy || occupied()) return t.tradeBusy;
      if (rom === null) return t.noTrade;
      const loaded = rom && read(rom.code.tradeEvent, HEAD)?.raw;
      if (!rom || !loaded || rom.head.some((b, i) => b !== loaded[i])) return t.tradeBusy;
      return isOtherSave(now.game) ? t.tradeOtherSave : null;
    },
    unfit({ item, species, form }) {
      if (item >= MAIL.from && item <= MAIL.to) return t.tradeMail;
      if (!rom) return t.tradeBusy;
      if (item !== 0 && !rom.rules.items(item)) return t.tradeItem;
      return form !== 0 && form >= rom.rules.forms(species) ? t.tradeForm : null;
    },
    block: { size: BLOCK_SIZE, mark: MARK, at: AT, box: BOX, boxWords: BOX_WORDS, steps: STEP },
    /** Debajo del bloque de la revancha, que es el más bajo de los del motor. */
    place() {
      const next = placeOf(u32);
      const at = (next ?? 0) - BLOCK_SIZE;
      return next !== null && at >= u32(program.map.freeFrom) ? at : null;
    },
    code(base) {
      const block = tradeBlock(rom!.code, program.data, base);
      start = block.start;
      return block.bytes;
    },
    start() {
      const now = field();
      return now !== null && caller.start(now.playerTask, { func: start, args: [now.game], onlyIf: { address: now.eventAt, value: 0 } });
    },
    starting: () => caller.running(),
    extra: ({ species, form }) => (species === SHAYMIN.species && form === SHAYMIN.sky ? [[BOX.sky, 1]] : []),
  });
}
