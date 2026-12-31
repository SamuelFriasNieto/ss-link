// Curar el equipo en Blanco y Negro (ADR 0063): la función del juego que lo hace y de dónde salen los datos.
import { isUnavailable, type Memory, type RomReader, type SessionContext } from '@ss-link/core';
import { BATTLE, GamePartyCare, monCare5, PK5_PARTY_SIZE, readTeam } from '@ss-link/family-pokemon';
import { CodeFinder, fingerprint } from '@ss-link/system-nds';
import { program } from './game';
import type { LiveMap } from './overworld/overworld';
import { memoryReader, saveIn } from './readers';
import { perMap, romStore } from './rom-files';
import type { VersionData } from './versions';

/** `(equipo)`: a cada uno, si existe, le pone los PS al máximo, le quita el estado y le devuelve los PP. Igual en `IRAS` y en `IRBS`. */
const HEAL = fingerprint('b5f8 1c07 .... .... 1c06 2500 2e00 dd10 1c38 1c29 .... .... 21a9 2200 1c04 .... .... 2800 d002 1c20 .... .... 1c6d 42b5 dbee bdf8');
/** El código fijo del juego, delante de los trozos que se cargan. */
const STATIC_CODE = { address: 0x02000000, length: 0x150000 };
/** Los PP base, en los datos de un movimiento. */
const PP = 5;

export function partyCare(
  ctx: SessionContext,
  { memory, region }: { memory: Memory; region: string },
  version: VersionData,
  live: LiveMap,
  rom: RomReader | undefined,
): GamePartyCare {
  const { u32 } = memoryReader(memory, region);
  const store = rom && romStore(rom);
  const basePp = perMap(async (move) => (await store?.file(program.archives.moves, move))?.[PP] ?? null);
  const care = new GamePartyCare({
    field: live.field,
    caller: live.caller,
    findHeal() {
      const code = memory.read(region, STATIC_CODE);
      return code ? new CodeFinder(code).only(HEAL) : undefined;
    },
    party() {
      const save = saveIn(u32, version);
      return save === null ? null : save + program.save.party;
    },
    team: (party) => readTeam((address, length) => memory.read(region, { address, length }), party, { size: PK5_PARTY_SIZE, care: monCare5 }),
    fighting() {
      const battle = ctx.capabilities.get(BATTLE);
      return !isUnavailable(battle) && !isUnavailable(battle.read());
    },
    basePp: (move) => basePp(move) ?? null,
  });
  const blocked = care.blocked.bind(care);
  // Sin saber dónde está nada en esta versión no es que no haya mapa: es que no se puede.
  care.blocked = () => (version.missing ? 'unsupported' : blocked());
  return care;
}
