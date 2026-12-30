import { isUnavailable, MemoryView, unavailable } from '@ss-link/core';
import { encodePartyPk4, encodeText4, type PartyReader } from '@ss-link/family-pokemon';
import { partyMon } from '@ss-link/family-pokemon/testing';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { battleReader, battleVia, findBattlePointer, readBattle, searchBattle } from './battle';
import { game } from './game';

const MAIN = { name: 'main', base: 0x02000000, size: 0x400000 };
const at = (addr: number) => addr - MAIN.base;
/** Direcciones de una sesión real de HeartGold EU. */
const POINTER = 0x021d1110;
const ROOT = 0x022c0284;
const PLAYER_PARTY = 0x022cad0c;
const ENEMY_PARTY = 0x022cb2dc;
/** Una estructura con forma de combate pero a la que no señala nada, más abajo en la RAM que la real. */
const DECOY = 0x02100000;
/** La copia vieja del salvaje que queda al huir: un PK4 suelto, sin equipo ni puntero. */
const STALE = 0x022a77dc;

const chikorita = partyMon({ pid: 0x1641a4af, species: 152, nickname: 'CHIKORITA', level: 5, hp: 19, maxHp: 20, ability: 65 });
const hoothoot = partyMon({ pid: 0x80c7a1df, species: 163, nickname: 'HOOTHOOT', level: 2, hp: 14, maxHp: 14, ability: 51 });
const sentret = partyMon({ pid: 0x1234, species: 161, nickname: 'SENTRET', level: 3, hp: 15, maxHp: 15 });
const geodude = partyMon({ pid: 0x5555, species: 74, nickname: 'GEODUDE', level: 9, hp: 0, maxHp: 32 });
const zubat = partyMon({ pid: 0x6666, species: 41, nickname: 'ZUBAT', level: 5, hp: 19, maxHp: 19 });
const pids = new Set([chikorita.pid]);

function writeParty(dv: DataView, buf: Uint8Array, addr: number, mons: ReturnType<typeof partyMon>[], capacity = 6) {
  dv.setUint32(at(addr), capacity, true);
  dv.setUint32(at(addr) + 4, mons.length, true);
  mons.forEach((m, i) => buf.set(encodePartyPk4(m), at(addr) + 8 + i * 236));
}

/**
 * El contexto del combate (`BattleContext`), con el hueco del equipo de cada combatiente desde +0x219C. En +0x21AB el juego
 * deja otros bytes que solo coinciden si el entrenador saca en orden (#128): aquí, siempre el 1 del rival.
 */
const CTX = 0x022c3000;
const OTHER_PARTY = 0x022cb8ac;
const ALLY_PARTY = 0x022cbe7c;
/** Los datos de cada combatiente, seguidos (SoulSilver España, `tools/duo-battle`). */
const BATTLERS = 0x022cc4bc;

/**
 * RAM en combate (o, con `inBattle: false`, como fuera de combate: en +0x6C hay un 1, no un puntero). `type` es el tipo
 * de combate del juego; `selected`, el hueco de cada combatiente (jugador, rival, jugador 2, rival 2); `names`, los de los
 * cuatro entrenadores; `others`, el equipo del rival 2 (+0x74), que solo usa el juego en los combates de dos entrenadores;
 * `mine`, el equipo de combate del jugador (+0x68), que el juego cambia durante el combate sin tocar el de la partida.
 * `partner`: el combate es el de tu pareja, como lo ve el invitado; su equipo va en +0x68 y `mine` en +0x70, con
 * capacidad 3 (HeartGold EU, `tools/duo-battle`).
 * `ids`: el número de cada entrenador, 12 bytes antes de los entrenadores (HeartGold EU, Platino ES y Diamante ES).
 * `bars`: el hueco que enseña la barra de PS de cada combatiente, que en el juego del invitado es lo único al día (#315).
 */
function ram({
  inBattle = true,
  enemies = [hoothoot],
  pointer = true,
  stale = false,
  decoy = false,
  type = 0,
  selected = [0, 0, 0, 0] as number[] | null,
  names = ['', '', '', ''],
  others = null as ReturnType<typeof partyMon>[] | null,
  mine = [chikorita],
  partner = null as ReturnType<typeof partyMon>[] | null,
  bars = null as number[] | null,
  ids = [0, 0, 0, 0],
} = {}) {
  const buf = new Uint8Array(MAIN.size);
  const dv = new DataView(buf.buffer);
  if (pointer) dv.setUint32(at(POINTER), ROOT, true);
  if (inBattle) {
    dv.setUint32(at(ROOT + 0x2c), type, true);
    if (selected) {
      dv.setUint32(at(ROOT + 0x30), CTX, true);
      buf.set(selected, at(CTX + 0x219c));
      buf.set([0, 1, 0, 0], at(CTX + 0x21ab));
    }
    bars?.forEach((slot, i) => {
      dv.setUint32(at(ROOT + 0x34 + i * 4), BATTLERS + i * 0x240, true);
      buf[at(BATTLERS + i * 0x240 + 0x4e)] = slot;
    });
    ids.forEach((id, i) => dv.setUint16(at(ROOT + 0xa0 + i * 2), id, true));
    names.forEach((name, i) => buf.set(new Uint8Array(encodeText4(name).buffer), at(ROOT + 0xac + i * 0x34 + 0x14)));
    dv.setUint32(at(ROOT + 0x68), PLAYER_PARTY, true);
    dv.setUint32(at(ROOT + 0x6c), ENEMY_PARTY, true);
    writeParty(dv, buf, PLAYER_PARTY, partner ?? mine);
    if (partner) {
      dv.setUint32(at(ROOT + 0x70), ALLY_PARTY, true);
      writeParty(dv, buf, ALLY_PARTY, mine, 3); // como en el juego: el del combatiente 2 se crea con capacidad 3
    }
    writeParty(dv, buf, ENEMY_PARTY, enemies);
    if (others) {
      dv.setUint32(at(ROOT + 0x74), OTHER_PARTY, true);
      writeParty(dv, buf, OTHER_PARTY, others);
    }
  } else {
    dv.setUint32(at(ROOT + 0x68), 0x02353250, true);
    dv.setUint32(at(ROOT + 0x6c), 1, true);
  }
  if (decoy) {
    // Parámetros de combate con forma de combate (mismos equipos) más abajo en RAM, a los que no señala ningún puntero.
    dv.setUint32(at(DECOY + 0x68), PLAYER_PARTY, true);
    dv.setUint32(at(DECOY + 0x6c), ENEMY_PARTY, true);
  }
  if (stale) buf.set(encodePartyPk4({ ...hoothoot, hp: 2 }), at(STALE));
  return new MemoryView(MAIN, buf);
}

/** Tipos de combate del juego (`BATTLE_TYPE_*` de pret). */
const TYPE = { trainer: 1, doubles: 2, link: 4, multi: 8 };
const bellsprout = (pid: number) => partyMon({ pid, species: 69, nickname: 'BELLSPROUT', level: 3, hp: 16, maxHp: 16 });

describe('readBattle', () => {
  test('en combate: tu equipo y el bando rival', () => {
    expect(readBattle(game, ram(), ROOT, pids)).toMatchObject({ player: { mons: [{ species: 152 }] }, foes: [{ mons: [{ species: 163, ability: 51 }] }] });
  });

  // #127: «Tu equipo» enseña el equipo de combate, con el que está en el campo marcado, como el rival.
  test('tu bando: el equipo de combate en el orden del juego, y quién está en el campo', () => {
    const view = ram({ mine: [geodude, chikorita], selected: [1, 0, 0, 0] });
    expect(readBattle(game, view, ROOT, pids)?.player).toMatchObject({ mons: [{ species: 74 }, { species: 152 }], active: [1] });
  });

  test('tu bando en un doble: los dos huecos en el campo', () => {
    const view = ram({ type: TYPE.trainer | TYPE.doubles, mine: [chikorita, geodude, zubat], selected: [2, 0, 0, 0] });
    expect(readBattle(game, view, ROOT, pids)?.player.active).toEqual([2, 0]);
  });

  // Con dos entrenadores de tu lado (la pareja, o un acompañante), el combatiente 2 es el otro, con su propio equipo.
  test('tu bando en un combate de dos entrenadores: solo tu hueco', () => {
    const view = ram({ type: TYPE.trainer | TYPE.doubles | TYPE.multi, mine: [chikorita, geodude], others: [sentret], selected: [1, 0, 0, 0] });
    expect(readBattle(game, view, ROOT, pids)?.player.active).toEqual([1]);
  });

  // Al invitado de un combate en pareja, el juego le pone a la pareja de combatiente 0 y a él de 2: su equipo está en +0x70.
  test('el invitado de un combate en pareja: su bando es el del combatiente 2, y el rival se ve igual', () => {
    const view = ram({
      type: TYPE.trainer | TYPE.doubles | TYPE.link | TYPE.multi,
      mine: [chikorita, geodude],
      partner: [sentret],
      enemies: [bellsprout(1), bellsprout(2)],
      others: [zubat],
      names: ['', 'NICO', '', 'NICO'],
      bars: [0, 1, 1, 0],
    });
    expect(readBattle(game, view, ROOT, pids)).toMatchObject({
      kind: 'trainer',
      player: { mons: [{ species: 152 }, { species: 74 }], active: [1] },
      foes: [
        { trainer: 'NICO', active: [1] },
        { trainer: 'NICO', active: [0] },
      ],
    });
  });

  // #315: su juego sigue el combate del retado y no toca el contexto, que se queda en los primeros.
  describe('quién está en el campo, en el juego del invitado', () => {
    const guest = { type: TYPE.trainer | TYPE.doubles | TYPE.link | TYPE.multi, mine: [geodude, chikorita], partner: [sentret], others: [zubat] };

    test('sale de las barras de PS, no del contexto', () => {
      const view = ram({ ...guest, enemies: [1, 2, 3].map(bellsprout), selected: [0, 0, 0, 0], bars: [0, 2, 1, 0] });
      expect(readBattle(game, view, ROOT, pids)).toMatchObject({ player: { active: [1] }, foes: [{ active: [2] }, { active: [0] }] });
    });

    test('un bando sin nadie en pie: nadie, aunque la barra se quede en el último', () => {
      const view = ram({ ...guest, enemies: [geodude], bars: [0, 0, 1, 0] });
      expect(readBattle(game, view, ROOT, pids)?.foes).toMatchObject([{ active: [] }, { active: [0] }]);
    });

    test('sin las barras no se sabe, y el resto vale', () => {
      const view = ram({ ...guest, enemies: [bellsprout(1)] });
      expect(readBattle(game, view, ROOT, pids)).toMatchObject({
        player: { mons: [{ species: 74 }, { species: 152 }], active: [] },
        foes: [{ active: [] }, { active: [] }],
      });
    });

    test('el anfitrión sigue con el contexto', () => {
      const view = ram({
        type: guest.type,
        mine: [geodude, chikorita],
        others: [zubat],
        enemies: [bellsprout(1), bellsprout(2)],
        selected: [1, 1, 0, 0],
        bars: [0, 0, 0, 0],
      });
      expect(readBattle(game, view, ROOT, pids)).toMatchObject({ player: { active: [1] }, foes: [{ active: [1] }, { active: [0] }] });
    });
  });

  test('sin dos entrenadores de tu lado, tu equipo solo vale en el primer lado', () => {
    const view = ram({ type: TYPE.trainer | TYPE.doubles, mine: [chikorita], partner: [sentret] });
    expect(readBattle(game, view, ROOT, pids)).toBeNull();
  });

  // El juego descifra cada Pokémon en su sitio: con la lectura anterior, el que está a medias no tira el combate.
  test('un Pokémon tuyo a medio descifrar sale como en la lectura anterior', () => {
    const view = ram({ mine: [chikorita] });
    view.raw.fill(0x5a, at(PLAYER_PARTY) + 8 + 0x10, at(PLAYER_PARTY) + 8 + 0x40);
    expect(readBattle(game, view, ROOT, pids)).toBeNull();
    expect(readBattle(game, view, ROOT, pids, [chikorita])?.player.mons).toEqual([chikorita]);
  });

  test('un salvaje: sin entrenador y en el campo', () => {
    expect(readBattle(game, ram(), ROOT, pids)).toMatchObject({ kind: 'wild', foes: [{ trainer: null, active: [0] }] });
  });

  test('un entrenador: su nombre, su equipo entero y quién está en el campo', () => {
    const enemies = [bellsprout(7), bellsprout(7), bellsprout(7)];
    const start = readBattle(game, ram({ type: TYPE.trainer, enemies, names: ['CHASE', 'NICO', 'CHASE', ''] }), ROOT, pids);
    expect(start).toMatchObject({ kind: 'trainer', foes: [{ trainer: 'NICO', active: [0] }] });
    expect(start?.foes).toHaveLength(1);
    expect(start?.foes[0].mons).toHaveLength(3);
    const later = readBattle(game, ram({ type: TYPE.trainer, enemies, names: ['CHASE', 'NICO'], selected: [0, 1, 0, 0] }), ROOT, pids);
    expect(later?.foes[0].active).toEqual([1]);
  });

  test('un entrenador que no saca en orden: en el campo, el hueco que eligió (#128)', () => {
    // Pegaso con Harder (HeartGold EU): tras el primero sacó el sexto; +0x21AB seguía diciendo el segundo.
    const enemies = [1, 2, 3, 4, 5, 6].map(bellsprout);
    const view = ram({ type: TYPE.trainer, enemies, names: ['', 'PEGASO'], selected: [0, 5, 0, 0] });
    expect(readBattle(game, view, ROOT, pids)?.foes[0].active).toEqual([5]);
  });

  test('un doble de un solo entrenador: un bando con dos en el campo', () => {
    const view = ram({ type: TYPE.trainer | TYPE.doubles, enemies: [bellsprout(1), bellsprout(2), bellsprout(3)], selected: [0, 0, 1, 2] });
    expect(readBattle(game, view, ROOT, pids)?.foes).toEqual([expect.objectContaining({ active: [0, 2] })]);
  });

  test('dos entrenadores a la vez: dos bandos, cada uno con su equipo y su nombre', () => {
    const view = ram({
      type: TYPE.trainer | TYPE.doubles | TYPE.multi,
      enemies: [bellsprout(1), bellsprout(2)],
      others: [sentret],
      names: ['', 'NICO', '', 'EDMOND'],
      selected: [0, 1, 0, 0],
    });
    expect(readBattle(game, view, ROOT, pids)?.foes).toMatchObject([
      { trainer: 'NICO', active: [1], mons: [{ species: 69 }, { species: 69 }] },
      { trainer: 'EDMOND', active: [0], mons: [{ species: 161 }] },
    ]);
  });

  test('un entrenador solo contra una pareja, con el equipo en los dos lados: un bando con todos (#317)', () => {
    const solo = {
      type: TYPE.trainer | TYPE.doubles | TYPE.link | TYPE.multi,
      enemies: [bellsprout(1), bellsprout(2)],
      others: [sentret, zubat],
      names: ['', 'PEGASO', '', 'PEGASO'],
      selected: [0, 1, 0, 1],
      ids: [0, 20, 0, 20],
    };
    expect(readBattle(game, ram(solo), ROOT, pids)?.foes).toMatchObject([
      { trainer: 'PEGASO', active: [1, 3], mons: [{ pid: 1 }, { pid: 2 }, { species: 161 }, { species: 41 }] },
    ]);
    // Dos reclutas se llaman igual, pero son dos.
    expect(readBattle(game, ram({ ...solo, ids: [0, 20, 0, 21] }), ROOT, pids)?.foes).toHaveLength(2);
  });

  test('unos salvajes en pareja (sin el bit de entrenador): dos bandos, sin nombre', () => {
    const view = ram({ type: TYPE.doubles | TYPE.link | TYPE.multi, others: [sentret], names: ['', 'X', '', 'Y'] });
    expect(readBattle(game, view, ROOT, pids)).toMatchObject({
      kind: 'wild',
      foes: [
        { trainer: null, active: [0] },
        { trainer: null, active: [0] },
      ],
    });
  });

  test('las posiciones son las del programa, no unas fijas', () => {
    const view = ram();
    const moved = { ...game, battleLayout: { ...game.battleLayout, player: 0x90, opponent: 0x94 } };
    expect(readBattle(moved, view, ROOT, pids)).toBeNull();
    const dv = new DataView(view.raw.buffer);
    dv.setUint32(at(ROOT + 0x90), PLAYER_PARTY, true);
    dv.setUint32(at(ROOT + 0x94), ENEMY_PARTY, true);
    dv.setUint32(at(ROOT + 0x68), 0, true);
    expect(readBattle(moved, view, ROOT, pids)?.foes[0].mons).toHaveLength(1);
    expect(findBattlePointer(moved, view, pids)).toBe(POINTER);
  });

  test('un hueco fuera del equipo, o sin contexto: nadie en el campo, y el resto vale', () => {
    const out = readBattle(game, ram({ type: TYPE.trainer, enemies: [bellsprout(1)], selected: [0, 5, 0, 0], names: ['', 'NICO'] }), ROOT, pids);
    expect(out?.foes[0]).toMatchObject({ trainer: 'NICO', active: [] });
    expect(readBattle(game, ram({ type: TYPE.trainer, selected: null }), ROOT, pids)?.foes[0].active).toEqual([]);
  });

  test('un nombre vacío o ilegible es null', () => {
    const view = ram({ type: TYPE.trainer, names: ['', ''] });
    expect(readBattle(game, view, ROOT, pids)?.foes[0].trainer).toBeNull();
    view.raw.fill(0x00, at(ROOT + 0xac + 0x34 + 0x14), at(ROOT + 0xac + 0x34 + 0x24));
    expect(readBattle(game, view, ROOT, pids)?.foes[0].trainer).toBeNull();
  });

  test('fuera de combate: null', () => {
    expect(readBattle(game, ram({ inBattle: false }), ROOT, pids)).toBeNull();
  });

  test('si tu equipo no está en el primer lado, no es tu combate: null', () => {
    expect(readBattle(game, ram(), ROOT, new Set([0xdead]))).toBeNull();
  });

  test('un equipo con un Pokémon que no se descifra no vale', () => {
    const view = ram();
    view.raw.fill(0x5a, at(ENEMY_PARTY) + 8, at(ENEMY_PARTY) + 8 + 236);
    expect(readBattle(game, view, ROOT, pids)).toBeNull();
  });

  test('punteros fuera de la RAM: null', () => {
    const view = ram();
    new DataView(view.raw.buffer).setUint32(at(ROOT + 0x6c), 0x41414141, true);
    expect(readBattle(game, view, ROOT, pids)).toBeNull();
  });
});

describe('localizar el combate', () => {
  test('con el puntero de la versión', () => {
    expect(battleVia(game, POINTER)(ram(), pids)?.foes[0].mons).toHaveLength(1);
    expect(battleVia(game, POINTER)(ram({ inBattle: false }), pids)).toBeNull();
  });

  test('sin datos, encuentra el puntero fijo a la estructura', () => {
    expect(findBattlePointer(game, ram(), pids)).toBe(POINTER);
  });

  test('una estructura con forma de combate sin puntero, más abajo en la RAM, no impide encontrar la real', () => {
    expect(findBattlePointer(game, ram({ decoy: true }), pids)).toBe(POINTER);
  });

  test('sin combate no encuentra nada, aunque quede la copia vieja del salvaje', () => {
    expect(findBattlePointer(game, ram({ inBattle: false, stale: true }), pids)).toBeNull();
  });

  test('en un combate en pareja, el invitado también encuentra el suyo', () => {
    const view = ram({ type: TYPE.trainer | TYPE.doubles | TYPE.link | TYPE.multi, partner: [sentret], others: [zubat] });
    expect(findBattlePointer(game, view, pids)).toBe(POINTER);
  });

  // Leer los 4 MiB palabra a palabra para el juego unos 200 ms en QuickJS (#559).
  test.each([true, false])('no lee la memoria palabra a palabra (en combate: %s)', (inBattle) => {
    const view = ram({ inBattle });
    const reads = vi.spyOn(DataView.prototype, 'getUint32');
    findBattlePointer(game, view, pids);
    const { length } = reads.mock.calls;
    reads.mockRestore();
    expect(length).toBeLessThan(10_000);
  });

  describe('búsqueda recordada', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    test('encuentra el combate y no vuelve a recorrer la RAM antes de tiempo', () => {
      const search = searchBattle(game);
      const out = ram({ inBattle: false });
      expect(search(out, pids)).toBeNull(); // busca y no hay
      expect(search(ram(), pids)).toBeNull(); // aún no toca volver a buscar
      vi.advanceTimersByTime(5000);
      expect(search(ram(), pids)?.foes[0].mons).toHaveLength(1);
    });

    test('con el puntero recordado, el combate siguiente se encuentra sin volver a buscar', () => {
      const search = searchBattle(game);
      expect(search(ram(), pids)?.foes[0].mons).toHaveLength(1); // busca y lo encuentra
      expect(search(ram({ inBattle: false }), pids)).toBeNull(); // fin del combate
      expect(search(ram(), pids)?.foes[0].mons).toHaveLength(1); // otro combate, dentro del plazo: sin buscar
    });
  });
});

describe('battleReader', () => {
  const party = (ok = true): PartyReader => ({ read: () => (ok ? { mons: [chikorita], source: 'engine' } : unavailable('x')) });
  const ctx = (view: MemoryView | null) => ({ locale: 'es', memory: () => view }) as never;

  test('un salvaje: su tarjeta completa', () => {
    const r = battleReader(ctx(ram()), party(), [{ locate: battleVia(game, POINTER), source: 'engine' }]).read();
    expect(r).toMatchObject({
      source: 'engine',
      kind: 'wild',
      foes: [{ trainer: null, active: [0], mons: [{ species: 163, level: 2, ability: 51, nickname: 'HOOTHOOT' }] }],
    });
  });

  test('sin combate, con motivo (y nunca la copia vieja)', () => {
    const r = battleReader(ctx(ram({ inBattle: false, stale: true })), party(), [{ locate: battleVia(game, POINTER), source: 'engine' }]).read();
    expect(r).toEqual({ unavailable: true, reason: 'No hay combate' });
  });

  test('un entrenador también se da, con su equipo entero', () => {
    const r = battleReader(ctx(ram({ type: TYPE.trainer, enemies: [hoothoot, sentret], names: ['', 'NICO'] })), party(), [
      { locate: battleVia(game, POINTER), source: 'engine' },
    ]).read();
    expect(r).toMatchObject({ kind: 'trainer', foes: [{ trainer: 'NICO', mons: [{ species: 163 }, { species: 161 }] }] });
  });

  test('sin memoria o sin equipo propio, no disponible', () => {
    expect(isUnavailable(battleReader(ctx(null), party(), [{ locate: battleVia(game, POINTER), source: 'engine' }]).read())).toBe(true);
    expect(isUnavailable(battleReader(ctx(ram()), party(false), [{ locate: battleVia(game, POINTER), source: 'engine' }]).read())).toBe(true);
  });

  test('con el puntero de la versión vacío (código sin verificar), busca la estructura y lo dice: scan', () => {
    const wrongPointer = 0x021d1150;
    const locators = [
      { locate: battleVia(game, wrongPointer), source: 'engine' as const },
      { locate: searchBattle(game), source: 'scan' as const },
    ];
    const r = battleReader(ctx(ram()), party(), locators).read();
    expect(r).toMatchObject({ source: 'scan', foes: [{ mons: [{ species: 163 }] }] });
  });

  // #127: durante el combate el juego trabaja con su copia del equipo, y solo la vuelca a la partida al acabar.
  test('tu bando sale del equipo de combate, no del de la partida', () => {
    const hurt = { ...chikorita, hp: 3 };
    const r = battleReader(ctx(ram({ mine: [hurt] })), party(), [{ locate: battleVia(game, POINTER), source: 'engine' }]).read();
    expect(r).toMatchObject({ player: { trainer: null, active: [0], mons: [{ species: 152, hp: 3 }] } });
  });

  test('recuerda la lectura anterior de tu bando: un Pokémon a medio descifrar no tira el combate', () => {
    const view = ram();
    const reader = battleReader(ctx(view), party(), [{ locate: battleVia(game, POINTER), source: 'engine' }]);
    expect(isUnavailable(reader.read())).toBe(false);
    view.raw.fill(0x5a, at(PLAYER_PARTY) + 8 + 0x10, at(PLAYER_PARTY) + 8 + 0x40);
    expect(reader.read()).toMatchObject({ player: { mons: [{ species: 152, hp: 19 }] } });
  });

  test('si el puntero de la versión vale, no busca: engine', () => {
    const locators = [
      { locate: battleVia(game, POINTER), source: 'engine' as const },
      { locate: searchBattle(game), source: 'scan' as const },
    ];
    expect(battleReader(ctx(ram()), party(), locators).read()).toMatchObject({ source: 'engine' });
  });
});
