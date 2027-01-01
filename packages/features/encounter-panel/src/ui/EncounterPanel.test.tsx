// @vitest-environment jsdom
import type { UiChannel } from '@ss-link/core';
import { useEvYields } from '@ss-link/family-pokemon/ui';
import { resetEvYieldsForTests, resetGameNamesForTests } from '@ss-link/family-pokemon/ui/testing';
import type { PartyMon } from '@ss-link/family-pokemon';
import { partyMon } from '@ss-link/family-pokemon/testing';
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import type { EncounterPanelMessage } from '../messages';
import { EncounterPanel } from './EncounterPanel';
import { DEFAULT_SETTINGS, ENCOUNTER_STORAGE_KEY, type EncounterSettings, resetEncounterSettingsForTests, useEncounterSettings } from './settings';

beforeEach(() => {
  resetGameNamesForTests();
  localStorage.clear();
  resetEncounterSettingsForTests();
});

/** Lo que se ha elegido en Ajustes, como si se hubiera guardado antes. */
function chosen(s: { wild?: Partial<EncounterSettings['wild']>; trainer?: Partial<EncounterSettings['trainer']> }) {
  localStorage.setItem(
    ENCOUNTER_STORAGE_KEY,
    JSON.stringify({ wild: { ...DEFAULT_SETTINGS.wild, ...s.wild }, trainer: { ...DEFAULT_SETTINGS.trainer, ...s.trainer } }),
  );
  resetEncounterSettingsForTests();
}
afterEach(cleanup);

function channel() {
  const listeners = new Set<(m: EncounterPanelMessage) => void>();
  const asked: EncounterPanelMessage[] = [];
  const ch: UiChannel<EncounterPanelMessage> = { post: (m) => void asked.push(m), on: (f) => (listeners.add(f), { dispose: () => void listeners.delete(f) }) };
  return { ch, asked, send: (m: EncounterPanelMessage) => act(() => listeners.forEach((cb) => cb(m))) };
}

const hoothoot = partyMon({ pid: 2, species: 163, nickname: 'HOOTHOOT', level: 2, hp: 14, maxHp: 14, ability: 51 });
/** Un combate contra ese salvaje, como lo manda la lógica. */
const wild = (mon: PartyMon): EncounterPanelMessage => ({ kind: 'wild', foes: [{ trainer: null, mons: [mon], active: [0], seen: [0] }] });

describe('panel del rival en combate', () => {
  test('de fábrica, contra un entrenador no enseña nada', () => {
    const { ch, send } = channel();
    const { container } = render(<EncounterPanel locale="es" channel={ch} shows={() => undefined} />);
    send({ kind: 'trainer', foes: [{ trainer: 'NICO', mons: [hoothoot], active: [0], seen: [0] }] });
    expect(container.textContent).toBe('');
  });

  const bellsprout = partyMon({ pid: 7, species: 69, nickname: 'BELLSPROUT', level: 3, hp: 16, maxHp: 16 });
  const sentret = partyMon({ pid: 8, species: 161, nickname: 'SENTRET', level: 5, hp: 15, maxHp: 20 });
  const nico = (seen: number[], active = [0]): EncounterPanelMessage => ({
    kind: 'trainer',
    foes: [{ trainer: 'NICO', mons: [bellsprout, sentret], active, seen }],
  });
  const rows = () => screen.getAllByRole('listitem').map((li) => li.querySelector('.mon-name')!.textContent);

  test('con los entrenadores a la vista: su nombre y su equipo, con «?» en los que aún no han salido', () => {
    chosen({ trainer: { show: true } });
    const { ch, send } = channel();
    render(<EncounterPanel locale="es" channel={ch} shows={() => undefined} />);
    send(nico([0]));
    expect(screen.getByRole('heading', { name: 'NICO' })).toBeTruthy();
    expect(rows()).toEqual(['BELLSPROUT', '???']);
  });

  test('el que está en el campo va marcado', () => {
    chosen({ trainer: { show: true, hideUnseen: false } });
    const { ch, send } = channel();
    render(<EncounterPanel locale="es" channel={ch} shows={() => undefined} />);
    send(nico([0, 1], [1]));
    expect(screen.getAllByRole('listitem').map((li) => li.getAttribute('aria-current'))).toEqual([null, 'true']);
  });

  test('sin «Ocultar», se ve el equipo entero desde el principio', () => {
    chosen({ trainer: { show: true, hideUnseen: false } });
    const { ch, send } = channel();
    render(<EncounterPanel locale="es" channel={ch} shows={() => undefined} />);
    send(nico([0]));
    expect(rows()).toEqual(['BELLSPROUT', 'SENTRET']);
  });

  test('solo pide los sprites de los que se ven', () => {
    chosen({ trainer: { show: true } });
    const { ch, asked, send } = channel();
    render(<EncounterPanel locale="es" channel={ch} shows={() => undefined} />);
    send(nico([0]));
    const looks = asked.flatMap((m) => ('t' in m && m.t === 'sprites' ? m.looks : []));
    expect(looks.map((l) => l.species)).toEqual([69]);
  });

  test('los datos ocultos en Entrenadores no salen en su lista', () => {
    chosen({ trainer: { show: true, hideUnseen: false, hidden: ['level'] } });
    const { ch, send } = channel();
    const { container } = render(<EncounterPanel locale="es" channel={ch} shows={() => undefined} />);
    send(nico([0, 1]));
    expect(container.textContent).not.toContain('Nv. 5');
    expect(container.textContent).toContain('15/20');
  });

  test('dos entrenadores a la vez: un bloque cada uno; sin nombre leído, «Entrenador»', () => {
    chosen({ trainer: { show: true } });
    const { ch, send } = channel();
    render(<EncounterPanel locale="es" channel={ch} shows={() => undefined} />);
    send({
      kind: 'trainer',
      foes: [
        { trainer: 'NICO', mons: [bellsprout], active: [0], seen: [0] },
        { trainer: null, mons: [sentret], active: [0], seen: [0] },
      ],
    });
    expect(screen.getAllByRole('heading').map((h) => h.textContent)).toEqual(['NICO', 'Entrenador']);
  });

  test('en combate es lo único que se ve de dónde estás', () => {
    const { ch, send } = channel();
    const shown: string[] = [];
    render(<EncounterPanel locale="es" channel={ch} shows={(what) => void shown.push(what)} />);
    send(wild(hoothoot));
    expect(shown.at(-1)).toBe('all');
    send({ reason: 'No hay combate' });
    expect(shown.at(-1)).toBe('nothing');
  });

  test('sin «Verlos» en Salvajes, contra un salvaje no enseña nada', () => {
    chosen({ wild: { show: false } });
    const { ch, send } = channel();
    const { container } = render(<EncounterPanel locale="es" channel={ch} shows={() => undefined} />);
    send(wild(hoothoot));
    expect(container.textContent).toBe('');
  });

  test('los datos ocultos en Salvajes no salen: ni el nivel de la cabecera ni la habilidad', () => {
    chosen({ wild: { hidden: ['level', 'ability'] } });
    const { ch, send } = channel();
    render(<EncounterPanel locale="es" channel={ch} shows={() => undefined} />);
    send(wild(hoothoot));
    expect(screen.getByText('14/14')).toBeTruthy();
    expect(screen.queryByText('Nv. 2')).toBeNull();
    expect(screen.queryByText('Vista Lince')).toBeNull();
  });

  test('sin nivel ni PS, el salvaje no los enseña en ningún sitio', () => {
    chosen({ wild: { hidden: ['level', 'hp'] } });
    const { ch, send } = channel();
    const { container } = render(<EncounterPanel locale="es" channel={ch} shows={() => undefined} />);
    send(wild(hoothoot));
    expect(container.querySelector('.hp')).toBeNull();
    expect(container.textContent).not.toMatch(/Nv\.|14\/14/);
  });

  test('un cambio en Ajustes se ve al momento en el panel', () => {
    const { ch, send } = channel();
    const { container } = render(<EncounterPanel locale="es" channel={ch} shows={() => undefined} />);
    send(nico([0]));
    expect(container.textContent).toBe('');
    const { result } = renderHook(() => useEncounterSettings());
    act(() => result.current[1]({ ...DEFAULT_SETTINGS, trainer: { ...DEFAULT_SETTINGS.trainer, show: true } }));
    expect(screen.getByRole('heading', { name: 'NICO' })).toBeTruthy();
  });

  test('unos salvajes en pareja: los dos', () => {
    const { ch, send } = channel();
    render(<EncounterPanel locale="es" channel={ch} shows={() => undefined} />);
    const sentret = partyMon({ pid: 3, species: 161, nickname: 'SENTRET', level: 3, hp: 15, maxHp: 15 });
    send({
      kind: 'wild',
      foes: [
        { trainer: null, mons: [hoothoot], active: [0], seen: [0] },
        { trainer: null, mons: [sentret], active: [0], seen: [0] },
      ],
    });
    expect(screen.getAllByRole('heading').map((h) => h.textContent)).toEqual(['Hoothoot salvaje', 'Sentret salvaje']);
  });

  test('sin combate no enseña nada', () => {
    const { ch, send } = channel();
    const { container } = render(<EncounterPanel locale="es" channel={ch} shows={() => undefined} />);
    expect(container.textContent).toBe('');
    send({ reason: 'No hay combate' });
    expect(container.textContent).toBe('');
  });

  test('con un salvaje, su nombre, nivel y tarjeta con la habilidad', () => {
    const { ch, send } = channel();
    render(<EncounterPanel locale="es" channel={ch} shows={() => undefined} />);
    send(wild(hoothoot));
    expect(screen.getByRole('heading', { name: 'Hoothoot salvaje' })).toBeTruthy();
    expect(screen.getByText('Nv. 2')).toBeTruthy();
    expect(screen.getByText('14/14')).toBeTruthy();
    expect(screen.getByText('Vista Lince')).toBeTruthy();
  });

  test('sus tipos, en la cabecera; ocultos en Salvajes, no', () => {
    const { ch, send } = channel();
    const { container } = render(<EncounterPanel locale="es" channel={ch} shows={() => undefined} />);
    send(wild(hoothoot));
    expect(Array.from(container.querySelectorAll('.mon-banner-type'), (t) => t.textContent)).toEqual(['Normal', 'Volador']);
    cleanup();
    chosen({ wild: { hidden: ['types'] } });
    render(<EncounterPanel locale="es" channel={ch} shows={() => undefined} />);
    send(wild(hoothoot));
    expect(screen.getByRole('heading', { name: 'Hoothoot salvaje' })).toBeTruthy();
    expect(screen.queryByText('Volador')).toBeNull();
  });

  test('«Todos los datos» lleva la tabla, y no repite lo de arriba', () => {
    const { ch, send } = channel();
    render(<EncounterPanel locale="es" channel={ch} shows={() => undefined} />);
    send(wild(hoothoot));
    expect(screen.queryByRole('table')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Todos los datos' }));
    expect(screen.getByRole('table')).toBeTruthy();
    expect(screen.getAllByText('Naturaleza')).toHaveLength(1);
  });

  test('al terminar el combate, desaparece', () => {
    const { ch, send } = channel();
    const { container } = render(<EncounterPanel locale="es" channel={ch} shows={() => undefined} />);
    send(wild(hoothoot));
    send({ reason: 'No hay combate' });
    expect(container.textContent).toBe('');
  });

  test('pide los nombres del juego, y con ellos la tarjeta usa el nombre de movimiento de la ROM', () => {
    const { ch, asked, send } = channel();
    render(<EncounterPanel locale="es" channel={ch} shows={() => undefined} />);
    expect(asked).toEqual([{ t: 'names' }]);
    const moves = Array.from({ length: 40 }, () => '');
    moves[33] = 'Embestida ROM';
    send(wild({ ...hoothoot, moves: [{ id: 33, pp: 35 }] }));
    send({ t: 'names', moves, abilities: null, items: null });
    expect(screen.getByText('Embestida ROM')).toBeTruthy();
  });

  test('unos nombres que llegan no borran al rival ni rompen el panel', () => {
    const { ch, send } = channel();
    render(<EncounterPanel locale="es" channel={ch} shows={() => undefined} />);
    send(wild(hoothoot));
    send({ t: 'names', moves: null, abilities: null, items: null });
    expect(screen.getByRole('heading', { name: 'Hoothoot salvaje' })).toBeTruthy();
  });

  test('unos nombres antes que ningún mensaje del combate no enseñan nada', () => {
    const { ch, send } = channel();
    const { container } = render(<EncounterPanel locale="es" channel={ch} shows={() => undefined} />);
    send({ t: 'names', moves: null, abilities: null, items: null });
    expect(container.textContent).toBe('');
  });
});

describe('los puntos de esfuerzo que da al derrotarlo', () => {
  beforeEach(resetEvYieldsForTests);
  const line = () => screen.queryByText('Al derrotarlo')?.nextElementSibling;

  test('de fábrica, la tarjeta del salvaje los lleva', () => {
    const { ch, send } = channel();
    const { container } = render(<EncounterPanel locale="es" channel={ch} shows={() => undefined} />);
    send(wild(hoothoot));
    expect(container.textContent).toContain('Al derrotarlo1 PE de PS');
  });

  test('y la de cada Pokémon del entrenador', () => {
    chosen({ trainer: { show: true } });
    const { ch, send } = channel();
    render(<EncounterPanel locale="es" channel={ch} shows={() => undefined} />);
    send({ kind: 'trainer', foes: [{ trainer: 'NICO', mons: [hoothoot], active: [0], seen: [0] }] });
    fireEvent.mouseEnter(screen.getByText('HOOTHOOT').closest('li')!);
    expect(line()?.textContent).toBe('1 PE de PS');
  });

  test('si se han apagado, no', () => {
    const { ch, send } = channel();
    const { container } = render(<EncounterPanel locale="es" channel={ch} shows={() => undefined} />);
    send(wild(hoothoot));
    const set = renderHook(() => useEvYields()).result.current[1];
    act(() => set(false));
    expect(container.textContent).not.toContain('Al derrotarlo');
  });
});

describe('los movimientos del salvaje', () => {
  const armed = {
    ...hoothoot,
    moves: [
      { id: 33, pp: 35 },
      { id: 45, pp: 40 },
      { id: 162, pp: 10 },
      { id: 57, pp: 15 },
    ],
  };
  const learned = { accuracy: 100, level: 1, pp: 35, description: null };
  const moves = [
    { ...learned, id: 33, type: 'normal' as const, category: 'physical' as const, power: 40 },
    { ...learned, id: 45, type: 'normal' as const, category: 'status' as const, power: null },
    { ...learned, id: 162, type: 'normal' as const, category: 'physical' as const, power: null },
  ];
  const boxes = () => screen.getAllByRole('list', { name: 'Movimientos' }).flatMap((l) => Array.from(l.children, (li) => li.textContent));

  test('cada uno con sus PP y, de lo que su especie aprende por nivel en la ROM, su tipo y su potencia', () => {
    const { ch, send } = channel();
    render(<EncounterPanel locale="es" channel={ch} shows={() => undefined} />);
    send(wild(armed));
    expect(boxes()).toEqual(['Placaje35 PP', 'Gruñido40 PP', 'Superdiente10 PP', 'Surf15 PP']);
    send({ t: 'learnset', species: 163, form: 0, moves });
    // Uno de estado no tiene potencia; el que hace un daño que no sale de ella, tampoco; el que no está en la lista se queda como estaba.
    expect(boxes()).toEqual(['Placaje35 PPNormalPot. 40', 'Gruñido40 PPNormalEstado', 'Superdiente10 PPNormalPot. —', 'Surf15 PP']);
  });

  test('si la ROM no se puede leer, con su nombre y sus PP', () => {
    const { ch, send } = channel();
    render(<EncounterPanel locale="es" channel={ch} shows={() => undefined} />);
    send(wild(armed));
    send({ t: 'learnset', species: 163, form: 0, moves: null });
    expect(boxes()[0]).toBe('Placaje35 PP');
  });

  test('ocultos en Salvajes, ni salen ni se piden', () => {
    chosen({ wild: { hidden: ['moves'] } });
    const { ch, asked, send } = channel();
    render(<EncounterPanel locale="es" channel={ch} shows={() => undefined} />);
    send(wild(armed));
    expect(screen.queryByText('Placaje')).toBeNull();
    expect(asked.some((m) => 't' in m && m.t === 'learnset')).toBe(false);
  });
});

describe('lo que aprende por nivel', () => {
  const tab = () => screen.queryByRole('button', { name: 'Movimientos que aprende' });
  const learnsets = (asked: EncounterPanelMessage[]) => asked.filter((m) => 't' in m && m.t === 'learnset');

  test('los del salvaje van plegados', () => {
    const { ch, asked, send } = channel();
    render(<EncounterPanel locale="es" channel={ch} shows={() => undefined} />);
    send(wild(hoothoot));
    fireEvent.click(tab()!);
    expect(learnsets(asked)).toEqual([{ t: 'learnset', species: 163, form: 0 }]);
    send({
      t: 'learnset',
      species: 163,
      form: 0,
      moves: [{ id: 33, level: 9, type: 'normal', category: 'physical', power: 40, accuracy: 100, pp: 35, description: 'Carga.' }],
    });
    expect(screen.getByText('Carga.')).toBeTruthy();
    send(wild({ ...hoothoot, hp: 3 }));
    expect(screen.getByText('Carga.')).toBeTruthy();
  });

  test.each(['moves', 'level'] as const)('con «%s» oculto en Salvajes, no se ofrecen', (field) => {
    chosen({ wild: { hidden: [field] } });
    const { ch, send } = channel();
    render(<EncounterPanel locale="es" channel={ch} shows={() => undefined} />);
    send(wild(hoothoot));
    expect(tab()).toBeNull();
  });

  const trainer: EncounterPanelMessage = { kind: 'trainer', foes: [{ trainer: 'NICO', mons: [hoothoot, { ...hoothoot, pid: 9 }], active: [0], seen: [0] }] };

  test('el del entrenador se fija con un clic; el «?» no', () => {
    chosen({ trainer: { show: true } });
    const { ch, asked, send } = channel();
    render(<EncounterPanel locale="es" channel={ch} shows={() => undefined} />);
    send(trainer);
    fireEvent.click(screen.getByText('???'));
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(screen.getByText('HOOTHOOT'));
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(learnsets(asked)).toHaveLength(1);
  });

  test('con los movimientos del entrenador ocultos, no', () => {
    chosen({ trainer: { show: true, hidden: ['moves'] } });
    const { ch, send } = channel();
    render(<EncounterPanel locale="es" channel={ch} shows={() => undefined} />);
    send(trainer);
    fireEvent.click(screen.getByText('HOOTHOOT'));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

test('en francés, el salvaje y su habilidad salen con su nombre en francés', () => {
  const { ch, send } = channel();
  render(<EncounterPanel locale="fr" channel={ch} shows={() => undefined} />);
  send(wild({ ...hoothoot, species: 16 }));
  expect(screen.getByRole('heading', { name: 'Roucool sauvage' })).toBeTruthy();
  expect(screen.getByText('Regard Vif')).toBeTruthy();
});

test('en inglés, el salvaje y el entrenador sin nombre salen en inglés', () => {
  chosen({ trainer: { show: true } });
  const { ch, send } = channel();
  render(<EncounterPanel locale="en" channel={ch} shows={() => undefined} />);
  send(wild(hoothoot));
  expect(screen.getByRole('heading', { name: 'Wild Hoothoot' })).toBeTruthy();
  expect(screen.getByText('Lv. 2')).toBeTruthy();
  send({ kind: 'trainer', foes: [{ trainer: null, mons: [hoothoot], active: [0], seen: [0] }] });
  expect(screen.getByRole('heading', { name: 'Trainer' })).toBeTruthy();
});
