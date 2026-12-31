import {
  CapabilityRegistry,
  EventBus,
  PortRegistry,
  UI_BRIDGE,
  unavailable,
  type CoreEvents,
  type Locale,
  type SessionContext,
  type UiBridge,
} from '@ss-link/core';
import {
  BATTLE,
  type BattleReader,
  type BattleSide,
  type CareBlock,
  GAME_TEXT,
  LEARNSETS,
  lookOf,
  PARTY,
  PARTY_CARE,
  type PartyCare,
  POSITION,
  type NamesMsg,
  type PartyMon,
  spriteKey,
  SPRITES,
} from '@ss-link/family-pokemon';
import { partyMon } from '@ss-link/family-pokemon/testing';
import { describe, expect, test, vi } from 'vitest';
import type { StatusMsg } from '../messages';
import { statusPanelLogic } from './index';

const chikorita: PartyMon = partyMon({ pid: 1, species: 152, nickname: 'CHIKORITA', level: 5, hp: 20, maxHp: 20 });

function ctx(locale: Locale = 'es') {
  const posted: (StatusMsg | NamesMsg)[] = [];
  const listeners = new Set<(m: unknown) => void>();
  const bridge: UiBridge = {
    channel: <M>() => ({
      post: (m: M) => void posted.push(m as StatusMsg),
      on: (cb: (m: M) => void) => (listeners.add(cb as (m: unknown) => void), { dispose: () => void listeners.delete(cb as (m: unknown) => void) }),
    }),
  };
  const ports = new PortRegistry();
  ports.set(UI_BRIDGE, bridge);
  const events = new EventBus<CoreEvents>();
  const c: SessionContext = {
    rom: { sha1: 'x', header: { title: 'T', gameCode: 'IPGS' }, systemId: 'nds' },
    match: null,
    locale,
    capabilities: new CapabilityRegistry(),
    ports,
    events,
    memory: () => null,
  };
  let count = 0; // los fotogramas siguen contando entre llamadas
  const frames = (n: number) => {
    for (let i = 0; i < n; i++) events.emit('frame', ++count);
  };
  /** Lo que pide la interfaz, y lo que tarda la lógica en contestar. */
  const ui = async (m: unknown) => {
    listeners.forEach((cb) => cb(m));
    await new Promise((r) => setTimeout(r, 0));
  };
  return { c, posted, frames, ui };
}

const sprites = (posted: unknown[]) => posted.filter((m) => (m as { t?: string }).t === 'sprite');

describe('statusPanelLogic', () => {
  test('declara que necesita el canal con la interfaz', () => {
    expect(statusPanelLogic.requiresPorts).toEqual([UI_BRIDGE]);
  });

  test('cada 6 fotogramas envía el equipo', () => {
    const { c, posted, frames } = ctx();
    c.capabilities.provide(PARTY, { read: () => ({ mons: [chikorita], source: 'engine' }) }, 'engine');
    statusPanelLogic.activate(c);
    frames(5);
    expect(posted).toEqual([]);
    frames(1);
    expect(posted).toEqual([{ party: { mons: [chikorita], source: 'engine' } }]);
  });

  // #127: en Gen 4 el combate lucha con su copia del equipo y solo la vuelca a la partida al acabar.
  describe('en combate', () => {
    const hurt = { ...chikorita, hp: 3 };
    const geodude = partyMon({ pid: 2, species: 74, nickname: 'GEODUDE', level: 9, hp: 0, maxHp: 32 });
    const side = (mons: PartyMon[], active: number[]): BattleSide => ({ trainer: null, mons, active });
    const withParty = () => {
      const t = ctx();
      t.c.capabilities.provide(PARTY, { read: () => ({ mons: [chikorita], source: 'engine' }) }, 'engine');
      return t;
    };

    test('envía tu bando del combate, con los que están en el campo', () => {
      const { c, posted, frames } = withParty();
      const battle = { kind: 'wild' as const, foes: [], player: side([geodude, hurt], [1]), source: 'engine' as const };
      c.capabilities.provide(BATTLE, { read: () => battle }, 'engine');
      statusPanelLogic.activate(c);
      frames(6);
      expect(posted).toEqual([{ party: { mons: [geodude, hurt], source: 'engine', active: [1] } }]);
    });

    // Un Pokémon del rival a medio descifrar tira una lectura del combate: el panel no vuelve por eso al equipo de antes.
    test('una lectura suelta sin combate no devuelve el equipo de la partida; varias seguidas, sí', () => {
      const { c, posted, frames } = withParty();
      const fighting = { kind: 'wild' as const, foes: [], player: side([hurt], [0]), source: 'engine' as const };
      let battle: ReturnType<BattleReader['read']> = fighting;
      c.capabilities.provide(BATTLE, { read: () => battle }, 'engine');
      statusPanelLogic.activate(c);
      frames(6);
      battle = unavailable('No hay combate');
      frames(6);
      battle = fighting;
      frames(6);
      battle = unavailable('No hay combate');
      frames(6 * 3);
      const fromBattle = { party: { mons: [hurt], source: 'engine', active: [0] } };
      const fromParty = { party: { mons: [chikorita], source: 'engine' } };
      expect(posted).toEqual([fromBattle, fromBattle, fromBattle, fromBattle, fromBattle, fromParty]);
    });

    test('sin combate, o si el motor no da tu bando, el equipo de la partida', () => {
      const { c, posted, frames } = withParty();
      let battle: ReturnType<BattleReader['read']> = unavailable('No hay combate');
      c.capabilities.provide(BATTLE, { read: () => battle }, 'engine');
      statusPanelLogic.activate(c);
      frames(6);
      battle = { kind: 'wild', foes: [side([geodude], [0])], source: 'engine' };
      frames(6);
      expect(posted).toEqual([0, 1].map(() => ({ party: { mons: [chikorita], source: 'engine' } })));
    });
  });

  // El panel ya no enseña el mapa ni las coordenadas: leerlas copiaría memoria para nada.
  test('no lee la posición', () => {
    const { c, frames } = ctx();
    let reads = 0;
    c.capabilities.provide(POSITION, { read: () => (reads++, { world: 'johto', mapId: 60, x: 695, y: 399 }) }, 'engine');
    c.capabilities.provide(PARTY, { read: () => ({ mons: [chikorita], source: 'engine' }) }, 'engine');
    statusPanelLogic.activate(c);
    frames(12);
    expect(reads).toBe(0);
  });

  test('si no hay equipo, envía el motivo', () => {
    const { c, posted, frames } = ctx();
    c.capabilities.provide(PARTY, { read: () => unavailable('Todavía no hay equipo') }, 'engine');
    statusPanelLogic.activate(c);
    frames(6);
    expect(posted[0]).toEqual({ party: { reason: 'Todavía no hay equipo' } });
  });

  test('sin la capacidad del equipo, envía su motivo', () => {
    const { c, posted, frames } = ctx();
    c.capabilities.provide(PARTY, unavailable('Este juego no se reconoce'), 'engine');
    statusPanelLogic.activate(c);
    frames(6);
    expect(posted[0]).toEqual({ party: { reason: 'Este juego no se reconoce' } });
  });

  // Los píxeles no van con el equipo, que se manda cada poco: solo cuando la interfaz los pide (ADR 0035).
  test('contesta con los sprites que pide la interfaz', async () => {
    const { c, posted, ui } = ctx();
    const sprite = { width: 1, height: 1, rgba: new Uint8Array([1, 2, 3, 255]) };
    c.capabilities.provide(SPRITES, { icon: async () => sprite }, 'engine');
    statusPanelLogic.activate(c);
    await ui({ t: 'sprites', looks: [lookOf(chikorita)] });
    expect(sprites(posted)).toEqual([{ t: 'sprite', key: spriteKey(lookOf(chikorita)), sprite }]);
  });

  test('sin sprites en este juego, contesta que no hay', async () => {
    const { c, posted, ui } = ctx();
    statusPanelLogic.activate(c);
    await ui({ t: 'sprites', looks: [lookOf(chikorita)] });
    await ui('cualquier cosa');
    expect(sprites(posted)).toEqual([{ t: 'sprite', key: spriteKey(lookOf(chikorita)), sprite: null }]);
  });

  // Los nombres del juego (ADR 0042): salen de la ROM propia, los pida la interfaz o no.
  const gameText = { names: async (kind: string) => [kind + '0', kind + '1'] };
  const namesMsg = { t: 'names', moves: ['move0', 'move1'], abilities: ['ability0', 'ability1'], items: ['item0', 'item1'] };

  test('al activarse manda los nombres sin que se los pidan', async () => {
    const { c, posted } = ctx();
    c.capabilities.provide(GAME_TEXT, gameText, 'engine');
    statusPanelLogic.activate(c);
    await new Promise((r) => setTimeout(r, 0));
    expect(posted).toEqual([namesMsg]);
  });

  test('contesta con los nombres que pide la interfaz', async () => {
    const { c, posted, ui } = ctx();
    c.capabilities.provide(GAME_TEXT, gameText, 'engine');
    statusPanelLogic.activate(c);
    await ui({ t: 'names' });
    expect(posted.filter((m) => 't' in m && m.t === 'names').at(-1)).toEqual(namesMsg);
    expect(posted).toHaveLength(2);
  });

  test('sin GAME_TEXT, contesta las tres listas a null', async () => {
    const { c, posted, ui } = ctx();
    statusPanelLogic.activate(c);
    await ui({ t: 'names' });
    expect(posted.at(-1)).toEqual({ t: 'names', moves: null, abilities: null, items: null });
  });

  // Lo que aprende cada uno (ADR 0066): se lee solo si la interfaz lo pide.
  test('contesta con lo que aprende el Pokémon que pide la interfaz', async () => {
    const { c, posted, ui } = ctx();
    const of = vi.fn(async () => []);
    c.capabilities.provide(LEARNSETS, { of }, 'engine');
    statusPanelLogic.activate(c);
    expect(of).not.toHaveBeenCalled();
    await ui({ t: 'learnset', species: 156, form: 0 });
    expect(posted.at(-1)).toEqual({ t: 'learnset', species: 156, form: 0, moves: [] });
  });

  test('al desactivarse deja de enviar y de contestar', async () => {
    const { c, posted, frames, ui } = ctx();
    statusPanelLogic.activate(c).dispose();
    frames(12);
    await ui({ t: 'sprites', looks: [lookOf(chikorita)] });
    expect(posted.filter((m) => (m as { t?: string }).t !== 'names')).toEqual([]); // los nombres de la activación ya salieron
  });
});

// ADR 0063: curar el equipo desde el panel, con la función del propio juego.
describe('curar el equipo', () => {
  const careWorld = (locale?: Locale) => {
    const t = ctx(locale);
    t.c.capabilities.provide(PARTY, { read: () => ({ mons: [chikorita], source: 'engine' }) }, 'engine');
    const game = { blocked: null as CareBlock | null, answer: 'started' as ReturnType<PartyCare['heal']>, healing: false, asked: 0 };
    const care: PartyCare = {
      blocked: () => game.blocked,
      heal: () => (game.asked++, game.answer === 'started' && (game.healing = true), game.answer),
      healing: () => game.healing,
    };
    t.c.capabilities.provide(PARTY_CARE, care, 'engine');
    statusPanelLogic.activate(t.c);
    const results = () => t.posted.filter((m) => (m as { t?: string }).t === 'heal-result');
    return { ...t, game, results };
  };

  test('con el equipo va si ahora se puede curar, o por qué no', () => {
    const { posted, frames, game } = careWorld();
    frames(6);
    expect(posted.at(-1)).toEqual({ party: { mons: [chikorita], source: 'engine' }, care: null });
    game.blocked = 'battle';
    frames(6);
    expect(posted.at(-1)).toMatchObject({ care: 'battle' });
  });

  test('sin la capacidad, el equipo va sin nada de curar: el panel no enseña el botón', () => {
    const { c, posted, frames } = ctx();
    c.capabilities.provide(PARTY, { read: () => ({ mons: [chikorita], source: 'engine' }) }, 'engine');
    statusPanelLogic.activate(c);
    frames(6);
    expect(posted.at(-1)).not.toHaveProperty('care');
  });

  test('al pedirlo, el juego cura y se avisa cuando lo ha hecho', async () => {
    const { ui, frames, game, results } = careWorld();
    await ui({ t: 'heal' });
    frames(1);
    expect(game.asked).toBe(1);
    expect(results()).toEqual([]);
    game.healing = false; // el juego avanza
    frames(1);
    expect(results()).toEqual([{ t: 'heal-result', result: 'healed', notice: '¡Tu equipo está como nuevo!' }]);
    frames(60);
    expect(game.asked).toBe(1);
  });

  test('si la app está pidiendo otra cosa al juego, lo vuelve a intentar', async () => {
    const { ui, frames, game, results } = careWorld();
    game.answer = 'busy';
    await ui({ t: 'heal' });
    frames(3);
    expect(game.asked).toBe(3);
    game.answer = 'started';
    frames(1);
    game.healing = false;
    frames(1);
    expect(results()).toEqual([{ t: 'heal-result', result: 'healed', notice: '¡Tu equipo está como nuevo!' }]);
  });

  test('si no se puede, dice por qué y no insiste', async () => {
    const { ui, frames, game, results } = careWorld();
    game.answer = 'healthy';
    await ui({ t: 'heal' });
    frames(10);
    expect(game.asked).toBe(1);
    expect(results()).toEqual([{ t: 'heal-result', result: 'healthy', notice: 'Tu equipo ya está en plena forma' }]);
  });

  test('lo cuenta en el idioma de la sesión', async () => {
    const { ui, frames, game, results } = careWorld('en');
    game.answer = 'battle';
    await ui({ t: 'heal' });
    frames(1);
    expect(results()).toEqual([{ t: 'heal-result', result: 'battle', notice: "You can't heal during a battle", failed: true }]);
  });

  test('si el juego no lo hace en unos segundos, se rinde y lo dice', async () => {
    const { ui, frames, game, results } = careWorld();
    game.answer = 'busy';
    await ui({ t: 'heal' });
    frames(299);
    expect(results()).toEqual([]);
    frames(1);
    expect(results()).toEqual([{ t: 'heal-result', result: 'timeout', notice: 'El juego no ha respondido: prueba otra vez', failed: true }]);
    frames(30);
    expect(results()).toHaveLength(1);
  });

  test('dos peticiones seguidas son una sola cura', async () => {
    const { ui, frames, game } = careWorld();
    await ui({ t: 'heal' });
    await ui({ t: 'heal' });
    frames(5);
    expect(game.asked).toBe(1);
  });
});
