// Lo que lee el motor, en una línea: así se comprueba una versión del juego sin abrir la app.
import { isUnavailable, type Unavailable } from '@ss-link/core';
import { type BattleSide, type MapItem, speciesName, type PartyMon } from '@ss-link/family-pokemon';

type Position = { world: string; mapId: number; x: number; y: number } | Unavailable | null;
type Party = { mons: PartyMon[]; source: 'engine' | 'scan' } | Unavailable | null;

const mon = (m: PartyMon) => (m.egg ? 'huevo' : `${m.nickname} (${speciesName(m.species)}) Nv. ${m.level} PS ${m.hp}/${m.maxHp}`);

/** `null`: no hay quien lo lea porque la ROM no se ha identificado (no hay sesión). Sin capacidad, llega su motivo. */
export function describeGame(position: Position, party: Party): string {
  const where =
    position === null
      ? 'posición: no hay quien la lea'
      : isUnavailable(position)
        ? `posición: ${position.reason}`
        : `mapa ${position.mapId} (${position.world}) · X ${position.x} · Y ${position.y}`;
  const team =
    party === null
      ? 'equipo: no hay quien lo lea'
      : isUnavailable(party)
        ? `equipo: ${party.reason}`
        : `equipo${party.source === 'scan' ? ' (buscado en la memoria)' : ''}: ${party.mons.map(mon).join(', ')}`;
  return `${where} | ${team}`;
}

type Battle = { kind: 'wild' | 'trainer'; foes: BattleSide[]; player?: BattleSide; source: 'engine' | 'scan' } | Unavailable | null;

/** El combate que lee el motor: cada bando rival y, si lo da, el tuyo, con los que están en el campo entre corchetes. */
export function describeBattle(battle: Battle): string {
  if (battle === null) return 'combate: no hay quien lo lea';
  if (isUnavailable(battle)) return `combate: ${battle.reason}`;
  const fighter = (m: PartyMon) => `${m.nickname} Nv. ${m.level} PS ${m.hp}/${m.maxHp}`;
  const team = (s: BattleSide) => s.mons.map((m, i) => (s.active.includes(i) ? `[${fighter(m)}]` : fighter(m))).join(', ');
  const sides = battle.foes.map((s) => (s.trainer ? `${s.trainer}: ${team(s)}` : team(s)));
  const you = battle.player ? ` | tú: ${team(battle.player)}` : '';
  return `combate contra ${battle.kind === 'trainer' ? 'entrenador' : 'salvaje'}${battle.source === 'scan' ? ' (buscado en la memoria)' : ''}: ${sides.join(' · ')}${you}`;
}

const KINDS: Record<MapItem['kind'], string> = { ball: 'suelo', hidden: 'oculto', gift: 'regalo', berry: 'baya' };

/** Los objetos del mapa (ADR 0067), con su nombre (o su número) y su casilla: los cogidos, con una marca. */
export function describeItems(items: MapItem[] | Unavailable | null, nameOf: (item: number) => string | undefined): string {
  if (items === null) return 'objetos: no hay quien los lea';
  if (isUnavailable(items)) return `objetos: ${items.reason}`;
  if (!items.length) return 'objetos: ninguno';
  return `objetos: ${items.map((i) => `${i.taken ? '[cogido] ' : ''}${KINDS[i.kind]} ${nameOf(i.item) ?? `#${i.item}`}${i.count > 1 ? ` x${i.count}` : ''}${i.x === null ? '' : ` (${i.x}, ${i.y})`}`).join(' · ')}`;
}
