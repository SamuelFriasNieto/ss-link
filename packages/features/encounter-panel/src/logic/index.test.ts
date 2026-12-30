import { CapabilityRegistry, EventBus, PortRegistry, UI_BRIDGE, unavailable, type CoreEvents, type SessionContext, type UiBridge } from '@ss-link/core';
import { BATTLE, GAME_TEXT, lookOf, type NamesMsg, type PartyMon, spriteKey, SPRITES } from '@ss-link/family-pokemon';
import { partyMon } from '@ss-link/family-pokemon/testing';
import { describe, expect, test } from 'vitest';
import type { EncounterPanelMessage } from '../messages';
import { encounterPanelLogic } from './index';

const hoothoot = partyMon({ pid: 2, species: 163, nickname: 'HOOTHOOT', level: 2, hp: 14, maxHp: 14, ability: 51 });

function ctx() {
  const posted: EncounterPanelMessage[] = [];
  const listeners = new Set<(m: unknown) => void>();
  const bridge: UiBridge = {
    channel: <M>() => ({
      post: (m: M) => void posted.push(m as EncounterPanelMessage),
      on: (cb: (m: M) => void) => (listeners.add(cb as (m: unknown) => void), { dispose: () => void listeners.delete(cb as (m: unknown) => void) }),
    }),
  };
  const ports = new PortRegistry();
  ports.set(UI_BRIDGE, bridge);
  const events = new EventBus<CoreEvents>();
  const c: SessionContext = {
    locale: 'es',
    rom: { sha1: 'x', header: { title: 'T', gameCode: 'IPKE' }, systemId: 'nds' },
    match: null,
    capabilities: new CapabilityRegistry(),
    ports,
    events,
    memory: () => null,
  };
  let count = 0;
  const frames = (n: number) => {
    for (let i = 0; i < n; i++) events.emit('frame', ++count);
  };
  const ui = async (m: unknown) => {
    listeners.forEach((cb) => cb(m));
    await new Promise((r) => setTimeout(r, 0));
  };
  return { c, posted, frames, ui };
}

const wild = (mons: PartyMon[] = [hoothoot]) => ({ kind: 'wild' as const, foes: [{ trainer: null, mons, active: [0] }], source: 'engine' as const });
const bellsprout = partyMon({ pid: 7, species: 69, nickname: 'BELLSPROUT', level: 3, hp: 16, maxHp: 16 });
const sentret = partyMon({ pid: 8, species: 161, nickname: 'SENTRET', level: 3, hp: 15, maxHp: 15 });
const nico = (active: number[], mons = [bellsprout, bellsprout, sentret]) => ({
  kind: 'trainer' as const,
  foes: [{ trainer: 'NICO', mons, active }],
  source: 'engine' as const,
});

describe('encounterPanelLogic', () => {
  test('cada 6 fotogramas, desde el 3, envía el combate: un salvaje, desvelado', () => {
    const { c, posted, frames } = ctx();
    c.capabilities.provide(BATTLE, { read: () => wild() }, 'engine');
    encounterPanelLogic.activate(c);
    frames(2);
    expect(posted).toEqual([]);
    frames(1);
    expect(posted).toHaveLength(1);
    frames(5);
    expect(posted).toHaveLength(1);
    expect(posted).toEqual([{ kind: 'wild', foes: [{ trainer: null, mons: [hoothoot], active: [0], seen: [0] }] }]);
  });

  /** Lo desvelado de cada lectura, leyendo el combate que diga `battle()` en cada vuelta. */
  function seenAlong(reads: (ReturnType<typeof nico> | ReturnType<typeof unavailable>)[]) {
    const { c, posted, frames } = ctx();
    let i = 0;
    c.capabilities.provide(BATTLE, { read: () => reads[Math.min(i++, reads.length - 1)] }, 'engine');
    encounterPanelLogic.activate(c);
    frames(6 * reads.length);
    return posted.map((m) => ('foes' in m ? m.foes.map((s) => s.seen) : null));
  }

  test('lo desvelado se acumula: el que sale y se va sigue desvelado', () => {
    expect(seenAlong([nico([0]), nico([1]), nico([2])])).toEqual([[[0]], [[0, 1]], [[0, 1, 2]]]);
  });

  test('otro combate (otros rivales) empieza de cero', () => {
    expect(seenAlong([nico([0]), nico([1]), nico([0], [sentret, bellsprout])])).toEqual([[[0]], [[0, 1]], [[0]]]);
  });

  test('si los mismos rivales cambian de sitio, cada uno sigue como estaba (#317)', () => {
    const [a, b, c] = [bellsprout, sentret, hoothoot];
    expect(seenAlong([nico([0], [a, b, c]), nico([2], [a, b, c]), nico([1], [c, b, a])])).toEqual([[[0]], [[0, 2]], [[0, 1, 2]]]);
    // Los iguales no se distinguen: siguen desvelados tantos como había.
    expect(seenAlong([nico([0], [a, a, b]), nico([2], [a, a, b]), nico([0], [b, a, a])])).toEqual([[[0]], [[0, 2]], [[0, 1]]]);
  });

  test('una lectura suelta sin combate no lo borra; el final del combate sí', () => {
    const gone = unavailable('No hay combate');
    expect(seenAlong([nico([0]), nico([1]), gone, nico([1])])).toEqual([[[0]], [[0, 1]], null, [[0, 1]]]);
    expect(seenAlong([nico([0]), nico([1]), gone, gone, gone, nico([0])])).toEqual([[[0]], [[0, 1]], null, null, null, [[0]]]);
  });

  test('con dos bandos, cada uno lleva lo suyo', () => {
    const { c, posted, frames } = ctx();
    const two = {
      kind: 'trainer' as const,
      foes: [
        { trainer: 'NICO', mons: [bellsprout, bellsprout], active: [1] },
        { trainer: 'EDMOND', mons: [sentret], active: [0] },
      ],
      source: 'engine' as const,
    };
    c.capabilities.provide(BATTLE, { read: () => two }, 'engine');
    encounterPanelLogic.activate(c);
    frames(6);
    expect(posted).toEqual([
      {
        kind: 'trainer',
        foes: [
          { ...two.foes[0], seen: [1] },
          { ...two.foes[1], seen: [0] },
        ],
      },
    ]);
  });

  test('sin combate, envía el motivo', () => {
    const { c, posted, frames } = ctx();
    c.capabilities.provide(BATTLE, { read: () => unavailable('No hay combate') }, 'engine');
    encounterPanelLogic.activate(c);
    frames(6);
    expect(posted).toEqual([{ reason: 'No hay combate' }]);
  });

  test('si el juego no ofrece BATTLE, envía el motivo sin romperse', () => {
    const { c, posted, frames } = ctx();
    encounterPanelLogic.activate(c);
    frames(6);
    expect(posted).toHaveLength(1);
    expect('reason' in posted[0]).toBe(true);
  });

  // Los nombres del juego (ADR 0042): salen de la ROM propia, los pida la interfaz o no.
  const namesMsg: NamesMsg = { t: 'names', moves: ['move0', 'move1'], abilities: ['ability0', 'ability1'], items: ['item0', 'item1'] };

  test('al activarse manda los nombres sin que se los pidan', async () => {
    const { c, posted } = ctx();
    c.capabilities.provide(GAME_TEXT, { names: async (kind) => [kind + '0', kind + '1'] }, 'engine');
    encounterPanelLogic.activate(c);
    await new Promise((r) => setTimeout(r, 0));
    expect(posted).toEqual([namesMsg]);
  });

  test('contesta con los nombres que pide la interfaz', async () => {
    const { c, posted, ui } = ctx();
    c.capabilities.provide(GAME_TEXT, { names: async (kind) => [kind + '0', kind + '1'] }, 'engine');
    encounterPanelLogic.activate(c);
    await ui({ t: 'names' });
    expect(posted).toEqual([namesMsg, namesMsg]);
  });

  test('sin GAME_TEXT, contesta las tres listas a null', async () => {
    const { c, posted, ui } = ctx();
    encounterPanelLogic.activate(c);
    await ui({ t: 'names' });
    expect(posted.at(-1)).toEqual({ t: 'names', moves: null, abilities: null, items: null });
  });

  test('al desactivarse deja de contestar', async () => {
    const { c, posted, ui } = ctx();
    encounterPanelLogic.activate(c).dispose();
    await ui({ t: 'names' });
    expect(posted.filter((m) => 't' in m)).toHaveLength(1); // solo el de la activación, que ya salió
  });

  test('contesta lo que aprende por nivel un Pokémon (ADR 0066)', async () => {
    const { c, posted, ui } = ctx();
    encounterPanelLogic.activate(c);
    await ui({ t: 'learnset', species: 163, form: 0 });
    expect(posted).toContainEqual({ t: 'learnset', species: 163, form: 0, moves: null });
  });

  test('contesta con los sprites que pide la lista del entrenador', async () => {
    const { c, posted, ui } = ctx();
    const sprite = { width: 1, height: 1, rgba: new Uint8Array([1, 2, 3, 255]) };
    c.capabilities.provide(SPRITES, { icon: async () => sprite }, 'engine');
    encounterPanelLogic.activate(c);
    await ui({ t: 'sprites', looks: [lookOf(sentret)] });
    expect(posted.filter((m) => 't' in m && m.t === 'sprite')).toEqual([{ t: 'sprite', key: spriteKey(lookOf(sentret)), sprite }]);
  });
});
