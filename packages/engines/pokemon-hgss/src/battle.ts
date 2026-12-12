// El combate de HG/SS: una estructura en memoria dinámica, con un puntero fijo en cada versión (`battlePointer`).
// Dentro, cuatro punteros a equipos de combate: +0x68 el jugador, +0x6C el rival, +0x70 y +0x74 los otros dos de un
// combate doble (fase 2). Cada equipo de combate tiene la forma del equipo del jugador: se lee con `readParty`.
// Al huir, el juego deja una copia suelta y vieja del salvaje: aquí nunca vale un PK4 suelto, solo la estructura entera.
import { isUnavailable, type MemoryView, type SessionContext, unavailable } from '@ss-link/core';
import { type BattleReader, PARTY_CAPACITY, type PartyMon, type PartyReader, readParty } from '@ss-link/family-pokemon';

export const BATTLE_LAYOUT = { player: 0x68, opponent: 0x6c } as const;
export const NO_BATTLE = 'No hay combate';
export const NOT_WILD = 'No hay un salvaje en combate';

/** Recorrer los 4 MiB de memoria cuesta varios milisegundos: no se repite en cada lectura (como en save-block.ts). */
const RETRY_MS = 5000;

export interface BattleSides {
  player: PartyMon[];
  opponent: PartyMon[];
}

/** El puntero guardado en `addr`, si apunta dentro de la RAM. */
const pointerAt = (view: MemoryView, addr: number): number | null => {
  const p = view.u32(addr);
  return p !== null && p !== 0 && view.contains(p) ? p : null;
};

/** Un equipo de combate entero: todos sus Pokémon se descifran. */
const fullParty = (view: MemoryView, addr: number | null): PartyMon[] | null => {
  if (addr === null) return null;
  const mons = readParty(view, addr);
  return mons && mons.length === view.u32(addr + 4) ? mons : null;
};

/** Los dos lados del combate en `root`, si es un combate válido en el que está tu equipo; si no, null. */
export function readBattle(view: MemoryView, root: number, playerPids: ReadonlySet<number>): BattleSides | null {
  const player = fullParty(view, pointerAt(view, root + BATTLE_LAYOUT.player));
  const opponent = fullParty(view, pointerAt(view, root + BATTLE_LAYOUT.opponent));
  if (!player || !opponent || !player.some((m) => playerPids.has(m.pid))) return null;
  return { player, opponent };
}

/** Dónde está el combate ahora mismo (o null si no hay). */
export type LocateBattle = (view: MemoryView, playerPids: ReadonlySet<number>) => BattleSides | null;

/** Versión con datos: el puntero fijo está en su JSON. */
export const battleVia =
  (pointer: number): LocateBattle =>
  (view, pids) => {
    const root = pointerAt(view, pointer);
    return root === null ? null : readBattle(view, root, pids);
  };

/**
 * Versión sin datos: busca la estructura por su forma (dos punteros seguidos a equipos de combate, con tu equipo en el
 * primero) y después el primer puntero que la señala: los fijos van en memoria antes que los que se crean jugando.
 */
export function findBattlePointer(view: MemoryView, playerPids: ReadonlySet<number>): number | null {
  const { raw, region } = view;
  const dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  const inRam = (p: number) => p >= region.base && p - region.base + 4 <= raw.byteLength;
  const isPartyHeader = (p: number) => inRam(p) && dv.getUint32(p - region.base, true) === PARTY_CAPACITY;
  // Puede haber más de una estructura con forma de combate (parámetros que también empiezan por punteros a los equipos):
  // vale la primera a la que señala algún puntero, no simplemente la primera con la forma.
  const pointerTo = (root: number): number | null => {
    for (let off = 0; off + 4 <= raw.byteLength; off += 4) if (dv.getUint32(off, true) === root) return region.base + off;
    return null;
  };
  for (let off = 0; off + 8 <= raw.byteLength; off += 4) {
    // Filtro rápido: los dos punteros apuntan a algo que empieza como un equipo, antes de descifrar nada.
    if (!isPartyHeader(dv.getUint32(off, true)) || !isPartyHeader(dv.getUint32(off + 4, true))) continue;
    const candidate = region.base + off - BATTLE_LAYOUT.player;
    if (!readBattle(view, candidate, playerPids)) continue;
    const found = pointerTo(candidate);
    if (found !== null) return found;
  }
  return null;
}

/** Busca el puntero una vez y lo sigue como si fuera conocido; sin combate, vuelve a buscar como mucho cada RETRY_MS. */
export function searchBattle(): LocateBattle {
  let pointer: number | null = null;
  let lastSearch = -Infinity;
  return (view, pids) => {
    const known = pointer === null ? null : battleVia(pointer)(view, pids);
    if (known) return known;
    const now = Date.now();
    if (now - lastSearch < RETRY_MS) return null;
    lastSearch = now;
    pointer = findBattlePointer(view, pids) ?? pointer;
    return pointer === null ? null : battleVia(pointer)(view, pids);
  };
}

/** Cómo se localiza el combate y qué fuente se declara si funciona. */
export interface BattleLocator {
  locate: LocateBattle;
  source: 'engine' | 'scan';
}

/**
 * Fase 1: solo el rival de un combate contra un salvaje (el equipo rival tiene un único Pokémon). Prueba los
 * localizadores en orden: el puntero de la versión primero y, si la ROM solo coincide por código (sus datos pueden no
 * ser los suyos), la búsqueda después.
 */
export function battleReader(ctx: Pick<SessionContext, 'memory'>, party: PartyReader, locators: BattleLocator[]): BattleReader {
  return {
    read() {
      const view = ctx.memory();
      if (!view) return unavailable('No hay memoria del juego');
      const own = party.read();
      if (isUnavailable(own)) return unavailable(NO_BATTLE);
      const pids = new Set(own.mons.map((m) => m.pid));
      for (const { locate, source } of locators) {
        const battle = locate(view, pids);
        if (!battle) continue;
        if (battle.opponent.length !== 1) return unavailable(NOT_WILD);
        return { opponents: battle.opponent, source };
      }
      return unavailable(NO_BATTLE);
    },
  };
}
