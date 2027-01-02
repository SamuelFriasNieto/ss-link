// Cambiar un Pokémon del equipo por el de otro jugador (ADR 0082) en X e Y: el juego se para en el mapa con un evento nuestro
// (`code.ts`), en memoria pedida a la consola. Lo demás, en `GameTrade` de la familia.
import { decodeName6, decodePartyPk6, encodeName6, GameTrade, isSoundPk6, PK6_PARTY_SIZE } from '@ss-link/family-pokemon';
import { ArmFinder, OwnMemory } from '@ss-link/system-3ds';
import { streets } from '../game';
import type { Field } from '../overworld/field';
import { knownTo } from '../programs';
import { follow, type Game, pokemon, readProgram, started, teamSlots } from '../readers';
import { AT, BLOCK, BOX, BOX_WORDS, findTradeCode, MARK, OWN, PROFILE, PROFILE_SIZE, profileAt, STEP, type TradeCode, tradeBlock } from './code';
import type { TradeRules } from './rules';

/** Con los otros juegos de la generación, cuando los haya: cada uno rechaza lo que no conoce. */
const RULES = 'gen6';

export interface GameTradeDeps {
  /** Dónde acaba el programa. Undefined mientras se lee la ROM, y null si no cuadra. */
  end(): number | null | undefined;
  field(): Field | null;
  rules(): Promise<TradeRules | null>;
  /** Un combate en pareja o un reto en marcha o esperando. */
  occupied(): boolean;
}

const words = (...values: number[]) => new Uint8Array(Uint32Array.from(values).buffer);

export function gameTrade(game: Game, { end, field, rules, occupied }: GameTradeDeps): GameTrade {
  const { memory, region, version, texts: t } = game;
  const { program } = version;
  /** De la ROM: sin leer aún, o null si no cuadra. */
  let known: TradeRules | null | undefined;
  rules().then(
    (read) => (known = read),
    () => (known = null),
  );
  /** Del programa, que se busca una vez: sin buscar aún, o null si en esta versión no se puede. */
  let code: TradeCode | null | undefined;
  let own: OwnMemory | null = null;
  const findCode = (): TradeCode | null | undefined => {
    const block = end();
    if (code !== undefined || block === undefined) return code;
    const view = block === null ? null : readProgram(game, block);
    if (block === null || !view) return block === null ? (code = null) : undefined; // sin `view`, la consola aún no lo ha cargado
    code = findTradeCode(new ArmFinder(view));
    if (code) own = new OwnMemory(memory, region, { site: version.loopSite, to: version.loopStep, block }, { ...OWN, func: code.reserveMemory });
    return code;
  };

  return new GameTrade({
    rules: RULES,
    format: 'pk6',
    texts: t,
    memory,
    region,
    mon: { size: PK6_PARTY_SIZE, decode: decodePartyPk6, isSound: isSoundPk6 },
    save() {
      const at = started(game);
      if (typeof at !== 'number') return null;
      const [data, party] = [follow(game, at + program.gameData), follow(game, at + program.party)];
      const slots = party && teamSlots(game, party);
      return data && slots ? { profile: data + profileAt(program), team: slots.map((slot) => pokemon(game, slot)) } : null;
    },
    profile: {
      size: PROFILE_SIZE,
      name: PROFILE.name,
      nameChars: PROFILE.nameChars,
      id: PROFILE.id,
      gender: PROFILE.gender,
      decode: decodeName6,
      encode: (name) => encodeName6(name, PROFILE.nameChars),
    },
    busy() {
      const now = field();
      if (!now || now.busy || occupied()) return t.tradeBusy;
      if (known === null || findCode() === null) return t.noTrade;
      if (!known || !code) return t.tradeBusy;
      // El intercambio guarda, y una partida guardada en una calle de Luminalia puede no volver a abrirse (ADR 0077).
      return version.programId === 'xy' && streets[now.map] ? t.tradeStreets : null;
    },
    unfit(mon) {
      const { item, species, form } = mon;
      if (!known) return t.tradeBusy;
      if (item !== 0 && !known.items(item)) return t.tradeItem;
      if (!knownTo(version.archives, mon)) return t.tradeBroken;
      return form !== 0 && form >= known.forms(species) ? t.tradeForm : null;
    },
    block: { size: BLOCK.size, mark: MARK, at: AT, box: BOX, boxWords: BOX_WORDS, steps: STEP },
    // La consola tarda unos fotogramas en darla: mientras, no se puede empezar.
    place: () => (own?.ready() ? BLOCK.at : null),
    code: () => tradeBlock(code!, program),
    /** Como cuando el jugador habla con alguien: el juego lo pone en marcha en el fotograma siguiente. */
    start(base) {
      const now = field();
      if (!now || now.busy) return false;
      const event = new Uint8Array(program.event.size);
      event.set(words(base + AT.functions));
      return memory.write(region, base + AT.event, event) && memory.write(region, now.events, words(base + AT.event));
    },
    starting: () => false,
  });
}
