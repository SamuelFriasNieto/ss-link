// @vitest-environment jsdom
import type { UiChannel } from '@ss-link/core';
import { useEvYields } from '@ss-link/family-pokemon/ui';
import { resetEvYieldsForTests, resetGameNamesForTests, testSlot } from '@ss-link/family-pokemon/ui/testing';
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
    const { container } = render(<EncounterPanel channel={ch} slot={testSlot().slot} />);
    send({ kind: 'trainer', foes: [{ trainer: 'NICO', mons: [hoothoot], active: [0], seen: [0] }] });
    expect(container.textContent).toBe('');
  });

  const bellsprout = partyMon({ pid: 7, species: 69, nickname: 'BELLSPROUT', level: 3, hp: 16, maxHp: 16 });
  const sentret = partyMon({ pid: 8, species: 161, nickname: 'SENTRET', level: 5, hp: 15, maxHp: 20 });
  const nico = (seen: number[], active = [0]): EncounterPanelMessage => ({ kind: 'trainer', foes: [{ trainer: 'NICO', mons: [bellsprout, sentret], active, seen }] });
  const rows = () => screen.getAllByRole('listitem').map((li) => li.querySelector('.mon-name')!.textContent);

  test('con los entrenadores a la vista: su nombre y su equipo, con «?» en los que aún no han salido', () => {
    chosen({ trainer: { show: true } });
    const { ch, send } = channel();
    render(<EncounterPanel channel={ch} slot={testSlot().slot} />);
    send(nico([0]));
    expect(screen.getByRole('heading', { name: 'NICO' })).toBeTruthy();
    expect(rows()).toEqual(['BELLSPROUT', '???']);
  });

  test('el que está en el campo va marcado', () => {
    chosen({ trainer: { show: true, hideUnseen: false } });
    const { ch, send } = channel();
    render(<EncounterPanel channel={ch} slot={testSlot().slot} />);
    send(nico([0, 1], [1]));
    expect(screen.getAllByRole('listitem').map((li) => li.getAttribute('aria-current'))).toEqual([null, 'true']);
  });

  test('sin «Ocultar», se ve el equipo entero desde el principio', () => {
    chosen({ trainer: { show: true, hideUnseen: false } });
    const { ch, send } = channel();
    render(<EncounterPanel channel={ch} slot={testSlot().slot} />);
    send(nico([0]));
    expect(rows()).toEqual(['BELLSPROUT', 'SENTRET']);
  });

  test('solo pide los sprites de los que se ven', () => {
    chosen({ trainer: { show: true } });
    const { ch, asked, send } = channel();
    render(<EncounterPanel channel={ch} slot={testSlot().slot} />);
    send(nico([0]));
    const looks = asked.flatMap((m) => ('t' in m && m.t === 'sprites' ? m.looks : []));
    expect([...new Set(looks.map((l) => l.species))]).toEqual([69]); // la tira y la lista, cada una los suyos
  });

  test('los datos ocultos en Entrenadores no salen en su lista', () => {
    chosen({ trainer: { show: true, hideUnseen: false, hidden: ['level'] } });
    const { ch, send } = channel();
    const { container } = render(<EncounterPanel channel={ch} slot={testSlot().slot} />);
    send(nico([0, 1]));
    expect(container.textContent).not.toContain('Nv. 5');
    expect(container.textContent).toContain('15/20');
  });

  test('dos entrenadores a la vez: un bloque cada uno; sin nombre leído, «Entrenador»', () => {
    chosen({ trainer: { show: true } });
    const { ch, send } = channel();
    render(<EncounterPanel channel={ch} slot={testSlot().slot} />);
    send({
      kind: 'trainer',
      foes: [
        { trainer: 'NICO', mons: [bellsprout], active: [0], seen: [0] },
        { trainer: null, mons: [sentret], active: [0], seen: [0] },
      ],
    });
    expect(screen.getAllByRole('heading').map((h) => h.textContent)).toEqual(['NICO', 'Entrenador']);
  });

  test('en la tira, el salvaje con su nivel y sus PS; la ficha, solo con la tarjeta abierta', () => {
    const { ch, send } = channel();
    const { slot, shown } = testSlot(false);
    const { container } = render(<EncounterPanel channel={ch} slot={slot} />);
    send(wild(hoothoot));
    expect(container.textContent).toBe('Hoothoot salvajeNv. 2');
    expect(screen.getByLabelText('PS 14 de 14')).toBeTruthy();
    expect(shown.at(-1)).toBe('all');
    send({ reason: 'No hay combate' });
    expect(shown.at(-1)).toBe('nothing');
  });

  test('en la tira tampoco sale lo oculto, ni los Pokémon del entrenador que aún no se han visto', () => {
    chosen({ wild: { hidden: ['level', 'hp'] }, trainer: { show: true } });
    const { ch, send } = channel();
    const { container } = render(<EncounterPanel channel={ch} slot={testSlot(false).slot} />);
    send(wild(hoothoot));
    expect(container.textContent).toBe('Hoothoot salvaje');
    expect(container.querySelector('meter')).toBeNull();
    send(nico([0]));
    expect(container.textContent).toBe('NICO?');
    expect(container.querySelectorAll('.mon-sprite')).toHaveLength(1);
  });

  test('sin «Verlos» en Salvajes, contra un salvaje no enseña nada', () => {
    chosen({ wild: { show: false } });
    const { ch, send } = channel();
    const { container } = render(<EncounterPanel channel={ch} slot={testSlot().slot} />);
    send(wild(hoothoot));
    expect(container.textContent).toBe('');
  });

  test('los datos ocultos en Salvajes no salen: ni el nivel de la cabecera ni la habilidad', () => {
    chosen({ wild: { hidden: ['level', 'ability'] } });
    const { ch, send } = channel();
    render(<EncounterPanel channel={ch} slot={testSlot().slot} />);
    send(wild(hoothoot));
    expect(screen.getByText('PS 14/14')).toBeTruthy();
    expect(screen.queryByText('Habilidad Vista Lince')).toBeNull();
  });

  test('sin nivel ni PS, el salvaje no tiene línea de datos', () => {
    chosen({ wild: { hidden: ['level', 'hp'] } });
    const { ch, send } = channel();
    const { container } = render(<EncounterPanel channel={ch} slot={testSlot().slot} />);
    send(wild(hoothoot));
    expect(container.querySelector('.encounter > p.mono')).toBeNull();
  });

  test('un cambio en Ajustes se ve al momento en el panel', () => {
    const { ch, send } = channel();
    const { container } = render(<EncounterPanel channel={ch} slot={testSlot().slot} />);
    send(nico([0]));
    expect(container.textContent).toBe('');
    const { result } = renderHook(() => useEncounterSettings());
    act(() => result.current[1]({ ...DEFAULT_SETTINGS, trainer: { ...DEFAULT_SETTINGS.trainer, show: true } }));
    expect(screen.getByRole('heading', { name: 'NICO' })).toBeTruthy();
  });

  test('unos salvajes en pareja: los dos', () => {
    const { ch, send } = channel();
    render(<EncounterPanel channel={ch} slot={testSlot().slot} />);
    const sentret = partyMon({ pid: 3, species: 161, nickname: 'SENTRET', level: 3, hp: 15, maxHp: 15 });
    send({ kind: 'wild', foes: [{ trainer: null, mons: [hoothoot], active: [0], seen: [0] }, { trainer: null, mons: [sentret], active: [0], seen: [0] }] });
    expect(screen.getAllByRole('heading').map((h) => h.textContent)).toEqual(['Hoothoot salvaje', 'Sentret salvaje']);
  });

  test('sin combate no enseña nada', () => {
    const { ch, send } = channel();
    const { container } = render(<EncounterPanel channel={ch} slot={testSlot().slot} />);
    expect(container.textContent).toBe('');
    send({ reason: 'No hay combate' });
    expect(container.textContent).toBe('');
  });

  test('con un salvaje, su nombre, nivel y tarjeta con la habilidad', () => {
    const { ch, send } = channel();
    render(<EncounterPanel channel={ch} slot={testSlot().slot} />);
    send(wild(hoothoot));
    expect(screen.getByRole('heading', { name: 'Hoothoot salvaje' })).toBeTruthy();
    expect(screen.getByText('Nv. 2 · PS 14/14')).toBeTruthy();
    expect(screen.getByText('Habilidad Vista Lince')).toBeTruthy();
  });

  test('la tarjeta cabe en la columna: las gráficas van debajo de la tabla, no a su lado', () => {
    const { ch, send } = channel();
    const { container } = render(<EncounterPanel channel={ch} slot={testSlot().slot} />);
    send(wild(hoothoot));
    expect(container.querySelectorAll('.mon-card-table .stat-star, .mon-card-table .stat-bars-svg')).toHaveLength(0);
    expect(container.querySelector('.mon-card-charts')).not.toBeNull();
  });

  test('al terminar el combate, desaparece', () => {
    const { ch, send } = channel();
    const { container } = render(<EncounterPanel channel={ch} slot={testSlot().slot} />);
    send(wild(hoothoot));
    send({ reason: 'No hay combate' });
    expect(container.textContent).toBe('');
  });

  test('pide los nombres del juego, y con ellos la tarjeta usa el nombre de movimiento de la ROM', () => {
    const { ch, asked, send } = channel();
    render(<EncounterPanel channel={ch} slot={testSlot().slot} />);
    expect(asked).toEqual([{ t: 'names' }]);
    const moves = Array.from({ length: 40 }, () => '');
    moves[33] = 'Embestida ROM';
    send(wild({ ...hoothoot, moves: [{ id: 33, pp: 35 }] }));
    send({ t: 'names', moves, abilities: null, items: null });
    expect(screen.getByText('Embestida ROM')).toBeTruthy();
  });

  test('unos nombres que llegan no borran al rival ni rompen el panel', () => {
    const { ch, send } = channel();
    render(<EncounterPanel channel={ch} slot={testSlot().slot} />);
    send(wild(hoothoot));
    send({ t: 'names', moves: null, abilities: null, items: null });
    expect(screen.getByRole('heading', { name: 'Hoothoot salvaje' })).toBeTruthy();
  });

  test('unos nombres antes que ningún mensaje del combate no enseñan nada', () => {
    const { ch, send } = channel();
    const { container } = render(<EncounterPanel channel={ch} slot={testSlot().slot} />);
    send({ t: 'names', moves: null, abilities: null, items: null });
    expect(container.textContent).toBe('');
  });
});

describe('los puntos de esfuerzo que da al derrotarlo', () => {
  beforeEach(resetEvYieldsForTests);
  const line = () => screen.queryByText(/^PE al derrotarlo/);

  test('de fábrica, la tarjeta del salvaje los lleva', () => {
    const { ch, send } = channel();
    render(<EncounterPanel channel={ch} slot={testSlot().slot} />);
    send(wild(hoothoot));
    expect(line()?.textContent).toBe('PE al derrotarlo: 1 PS');
  });

  test('y la de cada Pokémon del entrenador', () => {
    chosen({ trainer: { show: true } });
    const { ch, send } = channel();
    render(<EncounterPanel channel={ch} slot={testSlot().slot} />);
    send({ kind: 'trainer', foes: [{ trainer: 'NICO', mons: [hoothoot], active: [0], seen: [0] }] });
    fireEvent.mouseEnter(screen.getByText('HOOTHOOT').closest('li')!);
    expect(line()?.textContent).toBe('PE al derrotarlo: 1 PS');
  });

  test('si se han apagado, no', () => {
    const { ch, send } = channel();
    render(<EncounterPanel channel={ch} slot={testSlot().slot} />);
    send(wild(hoothoot));
    const set = renderHook(() => useEvYields()).result.current[1];
    act(() => set(false));
    expect(line()).toBeNull();
  });
});

describe('lo que aprende por nivel', () => {
  const tab = () => screen.queryByRole('button', { name: 'Movimientos' });
  const learnsets = (asked: EncounterPanelMessage[]) => asked.filter((m) => 't' in m && m.t === 'learnset');

  test('el salvaje lleva las pestañas, abierto por los datos; la lista se pide al ir a «Movimientos»', () => {
    const { ch, asked, send } = channel();
    render(<EncounterPanel channel={ch} slot={testSlot().slot} />);
    send(wild(hoothoot));
    expect(screen.getByRole('table')).toBeTruthy();
    expect(learnsets(asked)).toEqual([]);
    fireEvent.click(tab()!);
    expect(learnsets(asked)).toEqual([{ t: 'learnset', species: 163, form: 0 }]);
    send({ t: 'learnset', species: 163, form: 0, moves: [{ id: 33, level: 9, type: 'normal', category: 'physical', power: 40, accuracy: 100, pp: 35, description: 'Carga.' }] });
    expect(screen.getByText('Carga.')).toBeTruthy();
    send(wild({ ...hoothoot, hp: 3 }));
    expect(screen.getByText('Carga.')).toBeTruthy();
  });

  test.each(['moves', 'level'] as const)('con «%s» oculto en Salvajes, sin pestañas', (field) => {
    chosen({ wild: { hidden: [field] } });
    const { ch, send } = channel();
    render(<EncounterPanel channel={ch} slot={testSlot().slot} />);
    send(wild(hoothoot));
    expect(screen.getByRole('table')).toBeTruthy();
    expect(tab()).toBeNull();
  });

  const trainer: EncounterPanelMessage = { kind: 'trainer', foes: [{ trainer: 'NICO', mons: [hoothoot, { ...hoothoot, pid: 9 }], active: [0], seen: [0] }] };

  test('el del entrenador se fija con un clic; el «?» no', () => {
    chosen({ trainer: { show: true } });
    const { ch, asked, send } = channel();
    render(<EncounterPanel channel={ch} slot={testSlot().slot} />);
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
    render(<EncounterPanel channel={ch} slot={testSlot().slot} />);
    send(trainer);
    fireEvent.click(screen.getByText('HOOTHOOT'));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
