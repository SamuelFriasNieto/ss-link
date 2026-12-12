import { isUnavailable, MemoryView, unavailable } from '@ss-link/core';
import { encodePartyPk4, type PartyReader } from '@ss-link/family-pokemon';
import { partyMon } from '@ss-link/family-pokemon/testing';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { battleReader, battleVia, findBattlePointer, NO_BATTLE, NOT_WILD, readBattle, searchBattle } from './battle';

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
const pids = new Set([chikorita.pid]);

function writeParty(dv: DataView, buf: Uint8Array, addr: number, mons: ReturnType<typeof partyMon>[]) {
  dv.setUint32(at(addr), 6, true);
  dv.setUint32(at(addr) + 4, mons.length, true);
  mons.forEach((m, i) => buf.set(encodePartyPk4(m), at(addr) + 8 + i * 236));
}

/** RAM en combate (o, con `inBattle: false`, como fuera de combate: en +0x6C hay un 1, no un puntero). */
function ram({ inBattle = true, enemies = [hoothoot], pointer = true, stale = false, decoy = false } = {}) {
  const buf = new Uint8Array(MAIN.size);
  const dv = new DataView(buf.buffer);
  if (pointer) dv.setUint32(at(POINTER), ROOT, true);
  if (inBattle) {
    dv.setUint32(at(ROOT + 0x68), PLAYER_PARTY, true);
    dv.setUint32(at(ROOT + 0x6c), ENEMY_PARTY, true);
    writeParty(dv, buf, PLAYER_PARTY, [chikorita]);
    writeParty(dv, buf, ENEMY_PARTY, enemies);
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

describe('readBattle', () => {
  test('en combate: los dos equipos', () => {
    expect(readBattle(ram(), ROOT, pids)).toMatchObject({ player: [{ species: 152 }], opponent: [{ species: 163, ability: 51 }] });
  });

  test('fuera de combate: null', () => {
    expect(readBattle(ram({ inBattle: false }), ROOT, pids)).toBeNull();
  });

  test('si tu equipo no está en el primer lado, no es tu combate: null', () => {
    expect(readBattle(ram(), ROOT, new Set([0xdead]))).toBeNull();
  });

  test('un equipo con un Pokémon que no se descifra no vale', () => {
    const view = ram();
    view.raw.fill(0x5a, at(ENEMY_PARTY) + 8, at(ENEMY_PARTY) + 8 + 236);
    expect(readBattle(view, ROOT, pids)).toBeNull();
  });

  test('punteros fuera de la RAM: null', () => {
    const view = ram();
    new DataView(view.raw.buffer).setUint32(at(ROOT + 0x6c), 0x41414141, true);
    expect(readBattle(view, ROOT, pids)).toBeNull();
  });
});

describe('localizar el combate', () => {
  test('con el puntero de la versión', () => {
    expect(battleVia(POINTER)(ram(), pids)?.opponent).toHaveLength(1);
    expect(battleVia(POINTER)(ram({ inBattle: false }), pids)).toBeNull();
  });

  test('sin datos, encuentra el puntero fijo a la estructura', () => {
    expect(findBattlePointer(ram(), pids)).toBe(POINTER);
  });

  test('una estructura con forma de combate sin puntero, más abajo en la RAM, no impide encontrar la real', () => {
    expect(findBattlePointer(ram({ decoy: true }), pids)).toBe(POINTER);
  });

  test('sin combate no encuentra nada, aunque quede la copia vieja del salvaje', () => {
    expect(findBattlePointer(ram({ inBattle: false, stale: true }), pids)).toBeNull();
  });

  describe('búsqueda recordada', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    test('encuentra el combate y no vuelve a recorrer la RAM antes de tiempo', () => {
      const search = searchBattle();
      const out = ram({ inBattle: false });
      expect(search(out, pids)).toBeNull(); // busca y no hay
      expect(search(ram(), pids)).toBeNull(); // aún no toca volver a buscar
      vi.advanceTimersByTime(5000);
      expect(search(ram(), pids)?.opponent).toHaveLength(1);
    });

    test('con el puntero recordado, el combate siguiente se encuentra sin volver a buscar', () => {
      const search = searchBattle();
      expect(search(ram(), pids)?.opponent).toHaveLength(1); // busca y lo encuentra
      expect(search(ram({ inBattle: false }), pids)).toBeNull(); // fin del combate
      expect(search(ram(), pids)?.opponent).toHaveLength(1); // otro combate, dentro del plazo: sin buscar
    });
  });
});

describe('battleReader', () => {
  const party = (ok = true): PartyReader => ({ read: () => (ok ? { mons: [chikorita], source: 'engine' } : unavailable('x')) });
  const ctx = (view: MemoryView | null) => ({ memory: () => view }) as never;

  test('un salvaje: su tarjeta completa', () => {
    const r = battleReader(ctx(ram()), party(), [{ locate: battleVia(POINTER), source: 'engine' }]).read();
    expect(r).toMatchObject({ source: 'engine', opponents: [{ species: 163, level: 2, ability: 51, nickname: 'HOOTHOOT' }] });
  });

  test('sin combate, con motivo (y nunca la copia vieja)', () => {
    const r = battleReader(ctx(ram({ inBattle: false, stale: true })), party(), [{ locate: battleVia(POINTER), source: 'engine' }]).read();
    expect(r).toEqual({ unavailable: true, reason: NO_BATTLE });
  });

  test('un equipo rival de varios (un entrenador): aún no, con motivo', () => {
    const r = battleReader(ctx(ram({ enemies: [hoothoot, sentret] })), party(), [{ locate: battleVia(POINTER), source: 'engine' }]).read();
    expect(r).toEqual({ unavailable: true, reason: NOT_WILD });
  });

  test('sin memoria o sin equipo propio, no disponible', () => {
    expect(isUnavailable(battleReader(ctx(null), party(), [{ locate: battleVia(POINTER), source: 'engine' }]).read())).toBe(true);
    expect(isUnavailable(battleReader(ctx(ram()), party(false), [{ locate: battleVia(POINTER), source: 'engine' }]).read())).toBe(true);
  });

  test('con el puntero de la versión vacío (código sin verificar), busca la estructura y lo dice: scan', () => {
    const wrongPointer = 0x021d1150;
    const locators = [
      { locate: battleVia(wrongPointer), source: 'engine' as const },
      { locate: searchBattle(), source: 'scan' as const },
    ];
    const r = battleReader(ctx(ram()), party(), locators).read();
    expect(r).toMatchObject({ source: 'scan', opponents: [{ species: 163 }] });
  });

  test('si el puntero de la versión vale, no busca: engine', () => {
    const locators = [
      { locate: battleVia(POINTER), source: 'engine' as const },
      { locate: searchBattle(), source: 'scan' as const },
    ];
    expect(battleReader(ctx(ram()), party(), locators).read()).toMatchObject({ source: 'engine' });
  });
});
