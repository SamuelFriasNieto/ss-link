import { unavailable } from '@ss-link/core';
import { type BattleReader, type BattleSide, decodePartyPk6, type PartyMon } from '@ss-link/family-pokemon';
import { moduleSegment } from '@ss-link/system-3ds';
import { SETUP } from './duo-battle/program';
import { bytes, follow, type Game, modules, pokemon, running } from './readers';

function trainerName(game: Game, setup: number, group: number): string | null {
  const layout = game.version.program.battle;
  const trainer = follow(game, setup + layout.trainer + (group - 1) * 4);
  const name = trainer && follow(game, trainer + layout.name);
  const text = name && follow(game, name + layout.string);
  const raw = text && bytes(game, text, layout.nameLength);
  if (!raw) return null;
  let result = '';
  for (let i = 0; i < raw.length; i += 2) {
    const unit = raw[i] | (raw[i + 1] << 8);
    if (!unit) return result || null;
    if (unit < 32 || unit === 0xffff) return null;
    result += String.fromCharCode(unit);
  }
  return null;
}

// El PK6 conserva la identidad y los IV, pero los PS pueden seguir intactos tras caer.
// Al megaevolucionar cambian la forma, la habilidad actual y las estadísticas de este objeto.
function fighter(game: Game, at: number): PartyMon | null {
  const m = game.version.program.battle.mon;
  const raw = bytes(game, at, m.size);
  const pk = pokemon(game, at);
  const mon = pk && decodePartyPk6(pk);
  if (!raw || !mon) return null;
  const view = new DataView(raw.buffer, raw.byteOffset, raw.length);
  const word = (offset: number) => view.getUint16(offset, true);
  const [hp, maxHp, level] = [word(m.hp), word(m.maxHp), raw[m.level]];
  if (word(m.species) !== mon.species || !maxHp || maxHp > 999 || hp > maxHp || !level || level > 100) return null;
  const [atk, def, spa, spd, spe] = Array.from({ length: 5 }, (_, i) => word(m.stats + 2 * i));
  const moves = [];
  for (let i = 0; i < 4; i++) {
    const offset = m.moves + i * m.stride;
    const id = word(offset);
    if (id) moves.push({ id, pp: raw[offset + 2] });
  }
  return { ...mon, level, hp, maxHp, item: word(m.item), form: raw[m.form], ability: word(m.ability), stats: { hp: maxHp, atk, def, spa, spd, spe }, moves };
}

function side(game: Game, context: number, setup: number, group: number, width: number, trainer: boolean): BattleSide | null {
  const { battle: layout, partySize } = game.version.program;
  const field = context + layout.field + group * layout.group;
  const count = follow(game, field + layout.count);
  if (!count || count > partySize) return null;
  const slots = context + layout.slots + (group % 2) * layout.perSide + Math.floor(group / 2) * partySize * 4;
  const mons: PartyMon[] = [];
  const order: number[] = [];
  for (let i = 0; i < count; i++) {
    const at = follow(game, slots + i * 4);
    const mon = at && fighter(game, at);
    if (!mon || order.includes(at)) return null;
    order.push(at);
    mons.push(mon);
  }
  // El juego reordena los punteros al sustituir a un combatiente. El PID no distingue dos iguales.
  const active: number[] = [];
  for (let i = 0; i < Math.min(width, count); i++) {
    const at = follow(game, field + i * 4);
    const slot = at ? order.indexOf(at) : -1;
    if (slot >= 0 && mons[slot].hp && !active.includes(slot)) active.push(slot);
  }
  return { mons, active, trainer: trainer ? trainerName(game, setup, group) : null };
}

export function battleReader(game: Game): BattleReader {
  const layout = game.version.program.battle;
  return {
    read() {
      const current = running(game);
      if (typeof current !== 'number') return current;
      const module = modules(game).get(layout.module);
      if (!module) return unavailable(game.texts.noBattle);
      const data = moduleSegment(game.memory, game.region, module, 'data')?.address;
      const context = data && follow(game, data + layout.context);
      const invalid = unavailable(game.texts.cannotRead);
      if (!context || follow(game, context + layout.owner) !== context - layout.header) return invalid;
      const setup = follow(game, context - layout.setup);
      const header = setup && bytes(game, setup, SETUP.seat + 1);
      if (!setup || !header) return invalid;
      if (header[0] > 1) return unavailable(game.texts.unknownBattle); // contra otro jugador, enseñaría su equipo
      const trainer = header[0] === 1;
      const format = header[1];
      const width = layout.active[format];
      if (!width || (trainer && format === layout.horde)) return invalid;
      // En un doble con compañero, cada entrenador ocupa un solo puesto de su bando.
      const hasPartner = (group: number) => !!follow(game, context + layout.field + group * layout.group + layout.count);
      const allied = hasPartner(2);
      const pairedFoes = hasPartner(3);
      // Entre dos consolas (un combate en pareja), el jugador está en su puesto, que puede ser el de compañero.
      const seat = header[SETUP.linked] === 1 && header[SETUP.seat] === 2 ? 2 : 0;
      const player = side(game, context, setup, seat, format === layout.horde || allied ? 1 : width, false);
      const foe = side(game, context, setup, 1, pairedFoes ? 1 : width, trainer);
      if (!player || !foe) return invalid;
      const foes = [foe];
      if (pairedFoes) {
        const partner = side(game, context, setup, 3, 1, trainer);
        if (!partner) return invalid;
        foes.push(partner);
      }
      return { kind: trainer ? 'trainer' : 'wild', foes, player, source: 'engine' };
    },
  };
}
