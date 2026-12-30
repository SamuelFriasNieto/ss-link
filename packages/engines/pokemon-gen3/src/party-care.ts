// Curar el equipo en Esmeralda (ADR 0063): la función del juego que lo hace y de dónde salen los datos.
import { GamePartyCare, monCare3, PK3_PARTY_SIZE } from '@ss-link/family-pokemon';
import type { Cartridge } from './cartridge';
import { cartridge as header } from './game';
import { fingerprint, type GameCode } from './overworld/code';
import { readField } from './overworld/field';
import { type Game, inBattle, PARTY_SIZE, view } from './readers';

/** Lo que ocupa la función y su huella, iguales en todas las versiones. Aparte de las del mapa: con otra, los amigos siguen. */
export const HEAL = { size: 0xb8, hash: 0xf656b937 };

/** `code`: el buzón de los amigos del mapa. Si ellos han pedido algo, hay que esperar. */
export function partyCare(game: Game, code: GameCode, rom: Cartridge | null): GamePartyCare {
  const { version } = game;
  const heal = version.functions.healParty;
  let basePp: number[] | null = null;
  /** La primera vez hay que leerlos de la ROM: mientras, null. */
  const readPp = async (cartridge: Cartridge) => {
    const [{ row, pp }, { count }] = [header.move, header.names.move];
    const moves = await cartridge.bytes(await cartridge.table('moveData'), count * row);
    return Array.from({ length: count }, (_, i) => moves.getUint8(i * row + pp));
  };
  return new GamePartyCare({
    field() {
      const field = readField(game);
      return field && { busy: field.busy, playerTask: 0 };
    },
    // La función no recibe nada: ya sabe dónde está el equipo.
    caller: { start: () => code.start({ func: 'healParty', args: [] }), running: () => code.running() },
    findHeal() {
      if (!code.install()) return code.unknown ? null : undefined;
      const found = view(game, heal, HEAL.size);
      return found && fingerprint(found.raw) === HEAL.hash ? heal : null;
    },
    party: () => version.party,
    team(party) {
      const count = view(game, version.partyCount, 1)?.u8(version.partyCount);
      const mons = view(game, party, PARTY_SIZE * PK3_PARTY_SIZE);
      if (count == null || !mons || count > PARTY_SIZE) return null;
      return Array.from({ length: count }, (_, i) => {
        const at = i * PK3_PARTY_SIZE;
        return { key: mons.u32(party + at)!, care: monCare3(mons.raw.slice(at, at + PK3_PARTY_SIZE)) };
      });
    },
    fighting: () => inBattle(game),
    basePp(move) {
      if (!basePp && rom) void rom.once('pp', () => readPp(rom)).then((read) => (basePp = read));
      return basePp?.[move] ?? null;
    },
  });
}
