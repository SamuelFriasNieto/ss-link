// El combate de HG/SS (`BattleSystem` en pret): una estructura en memoria dinámica, con un puntero fijo en cada versión
// (`battlePointer`). Dentro, el tipo de combate (+0x2C), su contexto (+0x30), cuatro punteros a equipos de combate (+0x68
// el jugador, +0x6C el rival, +0x70 y +0x74 los otros dos de un doble) y los cuatro entrenadores (+0xAC, 0x34 bytes cada
// uno, con el nombre en +0x14). En el contexto, desde +0x219C, qué hueco de su equipo tiene en el campo cada combatiente
// (`selectedMonIndex`): comprobado con HeartGold EU y un entrenador que no saca en orden (#128; `tools/battle`, caso
// «fuera de orden»). Un cambio en orden no basta para comprobarlo: +0x21AB, que se tomó antes, acierta con el primero y el
// segundo y luego se queda quieto. Cada equipo de combate tiene la forma del equipo del jugador: se lee
// con `readParty`. Al huir, el juego deja una copia suelta y vieja del salvaje: aquí nunca vale un PK4 suelto, solo la
// estructura entera. Los Pokémon iguales de un entrenador comparten PID: quién está en el campo no se puede saber por él.
import { isUnavailable, type MemoryView, type SessionContext, unavailable } from '@ss-link/core';
import { type BattleReader, type BattleSide, decodeText4, PARTY_CAPACITY, type PartyMon, type PartyReader, readParty } from '@ss-link/family-pokemon';

export const BATTLE_LAYOUT = { type: 0x2c, context: 0x30, player: 0x68, opponent: 0x6c, others: 0x74, trainers: 0xac } as const;
/**
 * Dentro del contexto del combate (`BATTLE_LAYOUT.context`): `selected`, el hueco del equipo de cada combatiente (jugador,
 * rival, jugador 2, rival 2), un byte cada uno. Otro juego de la 4.ª generación tiene el mismo campo en otro sitio:
 * `tools/battle --buscar` lo encuentra.
 */
export const BATTLE_CONTEXT = { selected: 0x219c } as const;
/** Cada entrenador ocupa 0x34 bytes; su nombre, 8 caracteres de 16 bits desde +0x14. */
const TRAINER = { size: 0x34, name: 0x14, chars: 8 } as const;
/** Tipos de combate (`BATTLE_TYPE_*` de pret). */
const TYPE = { trainer: 1, doubles: 2, multi: 8 } as const;
/** Los combatientes rivales: el 1 y el 3. */
const FOE = 1;
const FOE2 = 3;

export const NO_BATTLE = 'No hay combate';

/** Recorrer los 4 MiB de memoria cuesta varios milisegundos: no se repite en cada lectura (como en save-block.ts). */
const RETRY_MS = 5000;

export interface BattleSides {
  player: PartyMon[];
  kind: 'wild' | 'trainer';
  foes: BattleSide[];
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

/** El nombre del entrenador del combatiente `battler`, o null si está vacío o no se lee. */
function trainerName(view: MemoryView, root: number, battler: number): string | null {
  const at = root + BATTLE_LAYOUT.trainers + battler * TRAINER.size + TRAINER.name;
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
 * resto (el hueco en el campo, el nombre) se deja sin saber, sin tirar el combate.
 */
export function readBattle(view: MemoryView, root: number, playerPids: ReadonlySet<number>): BattleSides | null {
  const player = fullParty(view, pointerAt(view, root + BATTLE_LAYOUT.player));
  const opponent = fullParty(view, pointerAt(view, root + BATTLE_LAYOUT.opponent));
  if (!player || !opponent || !player.some((m) => playerPids.has(m.pid))) return null;
  const type = view.u32(root + BATTLE_LAYOUT.type) ?? 0;
  const kind = type & TYPE.trainer ? 'trainer' : 'wild';
  const context = pointerAt(view, root + BATTLE_LAYOUT.context);
  /** El hueco en el campo del combatiente, si es uno de su equipo. */
  const slot = (battler: number, mons: PartyMon[]): number[] => {
    const s = context === null ? null : view.u8(context + BATTLE_CONTEXT.selected + battler);
    return s !== null && s < mons.length ? [s] : [];
  };
  const side = (battler: number, mons: PartyMon[], active: number[]): BattleSide => ({
    trainer: kind === 'trainer' ? trainerName(view, root, battler) : null,
    mons,
    active,
  });
  // Con dos entrenadores (o unos salvajes en pareja), cada combatiente rival tiene su equipo; si no, los dos usan el del 1.
  const others = type & TYPE.multi ? fullParty(view, pointerAt(view, root + BATTLE_LAYOUT.others)) : null;
  if (others) return { player, kind, foes: [side(FOE, opponent, slot(FOE, opponent)), side(FOE2, others, slot(FOE2, others))] };
  const active = type & TYPE.doubles ? [...new Set([...slot(FOE, opponent), ...slot(FOE2, opponent)])] : slot(FOE, opponent);
  return { player, kind, foes: [side(FOE, opponent, active)] };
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
 * El combate en marcha, por bandos (ADR 0024). Prueba los localizadores en orden: el puntero de la versión primero y, si
 * la ROM solo coincide por código (sus datos pueden no ser los suyos), la búsqueda después.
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
        if (battle) return { kind: battle.kind, foes: battle.foes, source };
      }
      return unavailable(NO_BATTLE);
    },
  };
}
