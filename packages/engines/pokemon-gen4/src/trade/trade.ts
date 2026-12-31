// Cambiar un Pokémon del equipo por el de otro jugador (ADR 0082) en la 4.ª generación: el juego se para en el mapa con una
// tarea nuestra (`code.ts`). Lo demás, en `GameTrade` de la familia.
import type { Memory } from '@ss-link/core';
import { decodePartyPk4, decodeText4, encodeText4, GameTrade, isSoundPk4, PK4_PARTY_SIZE, type PartyMon } from '@ss-link/family-pokemon';
import { type GameCaller, freeMemory, type Overlay } from '@ss-link/system-nds';
import type { TradeProgram } from '../game';
import type { Field } from '../overworld/field';
import { CODE_PART } from '../overworld/game-code';
import type { Texts } from '../texts/es';
import { AT, BLOCK_SIZE, BOX, BOX_WORDS, findSaveGame, findTradeCode, FROM_END, MARK, PROFILE_SIZE, STEP, type TradeCode, tradeBlock } from './code';

const PARTY = { count: 4, mons: 8 };
/** Las cartas: lo escrito viaja en otra parte del Pokémon que no se puede comprobar. */
const MAIL = { from: 137, to: 148 };
/** Números sin objeto en toda la generación. */
const NO_ITEM = { from: 113, to: 134 };
/** Los cinco juegos de la generación se cambian entre sí, como en las consolas: cada uno rechaza lo que no conoce. */
const RULES = 'gen4';
/** El Pichu de la oreja picuda: el juego tampoco deja cambiarlo. */
const SPIKY_PICHU = { species: 172, form: 1 };

const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((v, i) => v === b[i]);

export interface GameTradeDeps {
  program: TradeProgram;
  texts: Texts;
  memory: Memory;
  region: string;
  /** El mapa en marcha. */
  field(): Field | null;
  caller: GameCaller;
  /** Dónde están el equipo y la ficha del jugador en la partida. */
  save(): { party: number; profile: number } | null;
  /** El trozo de esta ROM con la función de guardar (`trade.overlay`). */
  saveCode(): Promise<Overlay | null>;
  /** Un combate en pareja o un reto en marcha o esperando. */
  occupied(): boolean;
}

export function gameTrade({ program, texts: t, memory, region, field, caller, save, saveCode, occupied }: GameTradeDeps): GameTrade {
  /** Sin buscar aún (se busca con el mapa en marcha), o null si en esta versión no se puede. */
  let code: TradeCode | null | undefined;
  let saveGame: ReturnType<typeof findSaveGame> | undefined;
  /** La tarea del bloque que se ha puesto. */
  let task = 0;
  saveCode().then(
    (overlay) => (saveGame = overlay && findSaveGame(overlay)),
    () => (saveGame = null),
  );
  const u32 = (address: number) => memory.read(region, { address, length: 4 })?.u32(address) ?? null;
  const { trade, tradeMissing } = program;

  return new GameTrade({
    rules: RULES,
    format: 'pk4',
    texts: t,
    memory,
    region,
    mon: { size: PK4_PARTY_SIZE, decode: decodePartyPk4, isSound: isSoundPk4 },
    save() {
      const at = save();
      return at && { count: at.party + PARTY.count, mons: at.party + PARTY.mons, profile: at.profile };
    },
    profile: { ...program.profile, size: PROFILE_SIZE, gender: trade.gender, decode: decodeText4, encode: encodeText4 },
    busy() {
      const now = field();
      if (now && program.undergroundMaps?.includes(now.map)) return t.tradeUnderground; // allí el juego ya usa la conexión
      if (!now || now.busy || occupied()) return t.tradeBusy;
      if (code === undefined) {
        const view = memory.read(region, CODE_PART);
        if (view) code = findTradeCode(view);
      }
      if (code === null || saveGame === null) return t.noTrade;
      // El trozo con la función de guardar se lee de la ROM al empezar, y tiene que estar cargado.
      const loaded = saveGame && memory.read(region, { address: saveGame.at, length: saveGame.head.length })?.raw;
      return code && saveGame && loaded && same(loaded, saveGame.head) ? null : t.tradeBusy;
    },
    unfit({ item, species, form }: PartyMon) {
      if (item >= MAIL.from && item <= MAIL.to) return t.tradeMail;
      if (item > trade.lastItem || (item >= NO_ITEM.from && item <= NO_ITEM.to) || tradeMissing?.items.includes(item)) return t.tradeItem;
      if (form && tradeMissing?.forms.includes(species)) return t.tradeForm;
      return species === SPIKY_PICHU.species && form === SPIKY_PICHU.form ? t.tradePichu : null;
    },
    block: { size: BLOCK_SIZE, mark: MARK, at: AT, box: BOX, boxWords: BOX_WORDS, steps: STEP },
    place() {
      const free = freeMemory(u32, program);
      const base = ((free?.to ?? 0) - FROM_END) & ~0xf;
      return free && base >= free.from ? base : null;
    },
    code(base) {
      const block = tradeBlock(program, code!, saveGame!.at, base);
      task = block.task;
      return block.bytes;
    },
    start(base) {
      const now = field();
      return (
        now !== null &&
        caller.start(now.playerTask, {
          func: code!.createFieldTask,
          args: [now.at, task | 1, base + AT.box],
          onlyIf: { address: now.at + program.field.taskman, value: 0 },
        })
      );
    },
    starting: () => caller.running(),
  });
}
