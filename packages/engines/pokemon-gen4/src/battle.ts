// El combate de HG/SS y Platino (`BattleSystem` en pret): una estructura en memoria dinámica, con un puntero fijo en cada versión
// (`battlePointer`). Dentro, el tipo de combate (+0x2C), su contexto (+0x30), cuatro punteros a equipos de combate (+0x68
// el jugador, +0x6C el rival, +0x70 y +0x74 los otros dos de un doble) y los cuatro entrenadores (+0xAC, 0x34 bytes cada
// uno, con el nombre en +0x14). En el contexto, desde +0x219C, qué hueco de su equipo tiene en el campo cada combatiente
// (`selectedMonIndex`): comprobado con HeartGold EU y un entrenador que no saca en orden (#128; `tools/battle`, caso
// «fuera de orden»). Un cambio en orden no basta para comprobarlo: +0x21AB, que se tomó antes, acierta con el primero y el
// segundo y luego se queda quieto. Cada equipo de combate tiene la forma del equipo del jugador: se lee
// con `readParty`. Al huir, el juego deja una copia suelta y vieja del salvaje: aquí nunca vale un PK4 suelto, solo la
// estructura entera. Los Pokémon iguales de un entrenador comparten PID: quién está en el campo no se puede saber por él.
import type { Game } from './game';
import { isUnavailable, type MemoryView, type SessionContext, unavailable } from '@ss-link/core';
import { type BattleReader, type BattleSide, decodeText4, PARTY_CAPACITY, type PartyMon, type PartyReader, readParty } from '@ss-link/family-pokemon';
import { texts } from './texts';

/**
 * Dónde está cada cosa, en los datos del programa. Dentro del contexto del combate (`battleLayout.context`): `selected`,
 * el hueco del equipo de cada combatiente (jugador, rival, jugador 2, rival 2), un byte cada uno. Otro juego de la 4.ª
 * generación tiene el mismo campo en otro sitio: `tools/battle --buscar` lo encuentra. Dentro de los datos de cada
 * combatiente (cuatro punteros desde `battleLayout.battlers`): `barSlot`, el hueco del Pokémon que enseña su barra de PS.
 */
export type BattleData = Pick<Game, 'battleLayout' | 'battleContext' | 'battlerData'>;
/** Cada entrenador ocupa 0x34 bytes; su nombre, 8 caracteres de 16 bits desde +0x14. */
const TRAINER = { size: 0x34, name: 0x14, chars: 8 } as const;
/** El número de cada uno, de 16 bits, tanto antes de los entrenadores (HeartGold EU, Platino ES y Diamante ES). */
const TRAINER_IDS = 12;
/** Tipos de combate (`BATTLE_TYPE_*` de pret). */
const TYPE = { trainer: 1, doubles: 2, multi: 8 } as const;
/** Los combatientes: el jugador es el 0 (y su segundo en un doble, el 2); los rivales, el 1 y el 3. */
const PLAYER = 0;
const PLAYER2 = 2;
const FOE = 1;
const FOE2 = 3;

/** Recorrer los 4 MiB de memoria cuesta varios milisegundos: no se repite en cada lectura (como en save-block.ts). */
const RETRY_MS = 5000;

export interface BattleSides {
  /** Tu bando: el equipo de combate (`+0x68`), que el juego solo vuelca a la partida al acabar (#127). */
  player: BattleSide;
  kind: 'wild' | 'trainer';
  foes: BattleSide[];
}

/** El puntero guardado en `addr`, si apunta dentro de la RAM. */
const pointerAt = (view: MemoryView, addr: number): number | null => {
  const p = view.u32(addr);
  return p !== null && p !== 0 && view.contains(p) ? p : null;
};

/**
 * Un equipo de combate entero: todos sus Pokémon se descifran, o están en `before` (la lectura anterior). Con cualquier
 * capacidad: el del combatiente 2 de un combate en pareja el juego lo crea con 3.
 */
const fullParty = (view: MemoryView, addr: number | null, before: readonly PartyMon[] = []): PartyMon[] | null => {
  if (addr === null) return null;
  const mons = readParty(view, addr, before, { anyCapacity: true });
  return mons && mons.length === view.u32(addr + 4) ? mons : null;
};

/** El nombre del entrenador del combatiente `battler`, o null si está vacío o no se lee. */
function trainerName({ battleLayout }: BattleData, view: MemoryView, root: number, battler: number): string | null {
  const at = root + battleLayout.trainers + battler * TRAINER.size + TRAINER.name;
  const units = new Uint16Array(TRAINER.chars);
  for (let i = 0; i < TRAINER.chars; i++) {
    const u = view.u16(at + i * 2);
    if (u === null) return null;
    units[i] = u;
  }
  const name = decodeText4(units).trim();
  return name && !name.includes('?') ? name : null;
}

/**
 * Los lados del combate en `root`, si es un combate válido en el que está tu equipo; si no, null. Lo que no cuadra del
 * resto (el hueco en el campo, el nombre) se deja sin saber, sin tirar el combate. `before`: tu bando en la lectura
 * anterior, para el Pokémon que el juego tenga a medio descifrar. Solo el tuyo: los iguales de un rival comparten PID.
 */
export function readBattle(
  data: BattleData,
  view: MemoryView,
  root: number,
  playerPids: ReadonlySet<number>,
  before: readonly PartyMon[] = [],
): BattleSides | null {
  const { battleLayout, battleContext, battlerData } = data;
  const type = view.u32(root + battleLayout.type) ?? 0;
  // Con `MULTI` cada combatiente tiene su equipo: el 0 y el 2 son tu lado (tú y tu pareja o un acompañante), y el 3, otro
  // rival (o el segundo salvaje de una pareja). Sin él, el 2 y el 3 usan el equipo del 0 y del 1.
  const multi = (type & TYPE.multi) !== 0;
  const yours = (at: number) => {
    const mons = fullParty(view, pointerAt(view, root + at), before);
    return mons?.some((m) => playerPids.has(m.pid)) ? mons : null;
  };
  // En un combate en pareja, el compañero (el que se une al combate del retado) no es el combatiente 0: su juego pone ahí
  // al retado, y a él en el 2 (+0x70), con un equipo de capacidad 3. Lo comprueba el caso `ganar` de `tools/duo-battle`.
  const first = yours(battleLayout.player);
  const me = first ? PLAYER : PLAYER2;
  const player = first ?? (multi ? yours(battleLayout.ally) : null);
  const opponent = fullParty(view, pointerAt(view, root + battleLayout.opponent));
  if (!player || !opponent) return null;
  const kind = type & TYPE.trainer ? 'trainer' : 'wild';
  const context = pointerAt(view, root + battleLayout.context);
  // El contexto solo lo lleva al día el juego que decide el combate. El del invitado sigue al del retado y lo deja en los
  // primeros: ahí vale el hueco de la barra de PS, que cambia al salir otro (#315). Con todos debilitados, la barra se queda
  // en el último, y el contexto del retado, sin nadie.
  const shown = (battler: number, mons: PartyMon[]): number | null => {
    const bar = pointerAt(view, root + battleLayout.battlers + battler * 4);
    return bar === null || mons.every((m) => m.hp === 0) ? null : view.u8(bar + battlerData.barSlot);
  };
  const selected = (battler: number) => (context === null ? null : view.u8(context + battleContext.selected + battler));
  /** El hueco en el campo del combatiente, si es uno de su equipo. */
  const slot = (battler: number, mons: PartyMon[]): number[] => {
    const s = me === PLAYER2 ? shown(battler, mons) : selected(battler);
    return s !== null && s < mons.length ? [s] : [];
  };
  const side = (battler: number, mons: PartyMon[], active: number[]): BattleSide => ({
    trainer: kind === 'trainer' ? trainerName(data, view, root, battler) : null,
    mons,
    active,
  });
  /** Los huecos en el campo de los combatientes `a` y `b`, que comparten el equipo `mons` en un doble. */
  const both = (a: number, b: number, mons: PartyMon[]) => (type & TYPE.doubles ? [...new Set([...slot(a, mons), ...slot(b, mons)])] : slot(a, mons));
  const you = side(me, player, multi ? slot(me, player) : both(PLAYER, PLAYER2, player));
  const others = multi ? fullParty(view, pointerAt(view, root + battleLayout.others)) : null;
  if (others) {
    const id = (battler: number) => view.u16(root + battleLayout.trainers - TRAINER_IDS + battler * 2);
    const [first, second] = [slot(FOE, opponent), slot(FOE2, others)];
    // Un entrenador solo contra una pareja: su equipo está repartido entre los dos lados, y pasan de uno a otro (#317).
    if (kind === 'trainer' && id(FOE) && id(FOE) === id(FOE2)) {
      return { player: you, kind, foes: [side(FOE, [...opponent, ...others], [...first, ...second.map((s) => opponent.length + s)])] };
    }
    return { player: you, kind, foes: [side(FOE, opponent, first), side(FOE2, others, second)] };
  }
  return { player: you, kind, foes: [side(FOE, opponent, both(FOE, FOE2, opponent))] };
}

/** Dónde está el combate ahora mismo (o null si no hay). `before`, como en `readBattle`. */
export type LocateBattle = (view: MemoryView, playerPids: ReadonlySet<number>, before?: readonly PartyMon[]) => BattleSides | null;

/** Versión con datos: el puntero fijo está en su JSON. */
export const battleVia =
  (data: BattleData, pointer: number): LocateBattle =>
  (view, pids, before) => {
    const root = pointerAt(view, pointer);
    return root === null ? null : readBattle(data, view, root, pids, before);
  };

/**
 * Versión sin datos: busca la estructura por su forma (dos punteros seguidos a equipos de combate, con tu equipo en el
 * primero) y después el primer puntero que la señala: los fijos van en memoria antes que los que se crean jugando.
 */
export function findBattlePointer(data: BattleData, view: MemoryView, playerPids: ReadonlySet<number>): number | null {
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
    const candidate = region.base + off - data.battleLayout.player;
    if (!readBattle(data, view, candidate, playerPids)) continue;
    const found = pointerTo(candidate);
    if (found !== null) return found;
  }
  return null;
}

/** Busca el puntero una vez y lo sigue como si fuera conocido; sin combate, vuelve a buscar como mucho cada RETRY_MS. */
export function searchBattle(data: BattleData): LocateBattle {
  let pointer: number | null = null;
  let lastSearch = -Infinity;
  return (view, pids, before) => {
    const known = pointer === null ? null : battleVia(data, pointer)(view, pids, before);
    if (known) return known;
    const now = Date.now();
    if (now - lastSearch < RETRY_MS) return null;
    lastSearch = now;
    pointer = findBattlePointer(data, view, pids) ?? pointer;
    return pointer === null ? null : battleVia(data, pointer)(view, pids, before);
  };
}

/** Cómo se localiza el combate y qué fuente se declara si funciona. */
export interface BattleLocator {
  locate: LocateBattle;
  source: 'engine' | 'scan';
}

/**
 * El combate en marcha, por bandos (ADR 0024). Prueba los localizadores en orden: el puntero de la versión primero y, si
 * la ROM solo coincide por código (sus datos pueden no ser los suyos), la búsqueda después. Recuerda tu bando de la
 * última lectura, para el Pokémon que el juego tenga a medio descifrar.
 */
export function battleReader(ctx: Pick<SessionContext, 'memory' | 'locale'>, party: PartyReader, locators: BattleLocator[]): BattleReader {
  const t = texts[ctx.locale];
  let before: PartyMon[] = [];
  return {
    read() {
      const view = ctx.memory();
      if (!view) return unavailable(t.noMemory);
      const own = party.read();
      if (isUnavailable(own)) return unavailable(t.noBattle);
      const pids = new Set(own.mons.map((m) => m.pid));
      for (const { locate, source } of locators) {
        const battle = locate(view, pids, before);
        if (battle) {
          before = battle.player.mons;
          return { kind: battle.kind, foes: battle.foes, player: battle.player, source };
        }
      }
      before = [];
      return unavailable(t.noBattle);
    },
  };
}
