// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { LearnedMove } from '../capabilities';
import type { PartyMon } from '../gen4/pk4';
import { partyMon } from '../testing';
import { PartyList } from './PartyList';
import { MovesCard, TabbedCard } from './PinnedCard';
import { resetGameNamesForTests } from './testing';

beforeEach(resetGameNamesForTests);
afterEach(cleanup);

const quilava = partyMon({ pid: 1, species: 156, nickname: 'Brasa', level: 22, hp: 50, maxHp: 58 });
const geodude = partyMon({ pid: 2, species: 74, nickname: 'Roco', level: 16, hp: 30, maxHp: 40 });
const egg: PartyMon = { ...geodude, pid: 3, nickname: 'HUEVO', egg: true };

const move = (level: number, id: number, more: Partial<LearnedMove> = {}): LearnedMove => ({ id, level, type: 'normal', category: 'status', power: null, accuracy: null, pp: 40, description: `Descripción ${id}.`, ...more });
const LIST = [move(1, 33), move(20, 172), move(24, 111), move(42, 53, { type: 'fire', category: 'special', power: 95, accuracy: 100, pp: 15 })];
const NAMES = Object.assign([] as string[], { 33: 'Placaje', 53: 'Lanzallamas', 111: 'Rizo Defensa', 172: 'Rueda Fuego' });
for (let i = 0; i < NAMES.length; i++) NAMES[i] ??= '';

function setup(mons: PartyMon[] = [quilava, geodude, egg], more: Partial<ComponentProps<typeof PartyList>> = {}) {
  const listeners = new Set<(m: unknown) => void>();
  const posted: { t: string }[] = [];
  const ch = { post: (m: { t: string }) => void posted.push(m), on: (cb: (m: unknown) => void) => (listeners.add(cb), { dispose: () => void listeners.delete(cb) }) };
  const list = (m: PartyMon[], now = more) => (
    <>
      <PartyList mons={m} channel={ch} learnsets={ch} {...now} />
      <button>fuera</button>
    </>
  );
  const { rerender } = render(list(mons));
  const send = (m: unknown) => act(() => listeners.forEach((cb) => cb(m)));
  send({ t: 'names', moves: NAMES, abilities: null, items: null });
  return {
    send,
    asked: () => posted.filter((m) => m.t === 'learnset'),
    answer: (moves: LearnedMove[] | null = LIST, species = 156) => send({ t: 'learnset', species, form: 0, moves }),
    update: (m: PartyMon[], now = more) => rerender(list(m, now)),
  };
}
const row = (name: string) => screen.getAllByText(name).find((e) => e.classList.contains('mon-name'))!.closest('li')!;
const pinned = () => screen.queryByRole('dialog');
const card = () => within(screen.getByRole('dialog'));
/** Un clic de ratón entero. */
const click = (e: Element) => {
  fireEvent.pointerDown(e);
  fireEvent.click(e, { detail: 1 });
};
const levels = () => card().queryAllByText(/^Nv\. \d+$/, { selector: '.learn-level' }).map((e) => e.textContent);

describe('fijar la tarjeta', () => {
  test('con el ratón encima sale la de siempre, y dice que se puede hacer clic', () => {
    setup();
    fireEvent.mouseEnter(row('Brasa'));
    expect(within(screen.getByRole('tooltip')).getByText('Clic: ver movimientos')).toBeTruthy();
    expect(pinned()).toBeNull();
  });

  test('sin `learnsets`, el clic no la fija ni se anuncia', () => {
    render(<PartyList mons={[quilava]} channel={{ post: () => {}, on: () => ({ dispose: () => {} }) }} />);
    fireEvent.mouseEnter(row('Brasa'));
    click(row('Brasa'));
    expect(pinned()).toBeNull();
    expect(screen.queryByText('Clic: ver movimientos')).toBeNull();
  });

  test('un clic la fija en «Movimientos», y entonces se pide la lista; antes no', () => {
    const { asked } = setup();
    fireEvent.mouseEnter(row('Brasa'));
    expect(asked()).toEqual([]);
    click(row('Brasa'));
    expect(asked()).toEqual([{ t: 'learnset', species: 156, form: 0 }]);
    expect(screen.queryByRole('tooltip')).toBeNull();
    expect(card().getByRole('button', { name: 'Movimientos' }).getAttribute('aria-pressed')).toBe('true');
  });

  test('fija, el ratón por otro no la cambia; un clic en otro, sí', () => {
    setup();
    click(row('Brasa'));
    fireEvent.mouseLeave(row('Brasa'));
    fireEvent.mouseEnter(row('Roco'));
    expect(card().getByText(/Brasa/)).toBeTruthy();
    expect(screen.queryByRole('tooltip')).toBeNull();
    click(row('Roco'));
    expect(card().getByText(/Roco/)).toBeTruthy();
  });

  test.each([
    ['la ✕', () => click(card().getByRole('button', { name: 'Cerrar' }))],
    ['otro clic en el mismo', () => click(row('Brasa'))],
    ['Escape', () => fireEvent.keyDown(document.body, { key: 'Escape' })],
    ['un clic fuera', () => fireEvent.pointerDown(screen.getByText('fuera'))],
  ])('la cierra %s, y no deja la del ratón', (_, close) => {
    setup();
    fireEvent.mouseEnter(row('Brasa'));
    act(() => row('Brasa').focus());
    click(row('Brasa'));
    close();
    expect(pinned()).toBeNull();
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  test('un clic dentro de la tarjeta no la cierra', () => {
    const { answer } = setup();
    click(row('Brasa'));
    answer();
    click(card().getByText('Lanzallamas'));
    expect(pinned()).toBeTruthy();
  });

  test('un huevo no se fija', () => {
    setup();
    click(row('Huevo'));
    expect(pinned()).toBeNull();
  });

  test('sigue a su Pokémon si cambia de sitio, y se cierra si se va', () => {
    const { update } = setup();
    click(row('Brasa'));
    update([geodude, quilava]);
    expect(card().getByText(/Brasa/)).toBeTruthy();
    update([geodude]);
    expect(pinned()).toBeNull();
  });
});

describe('con el teclado', () => {
  test('Intro la fija sin que la tecla llegue al juego, y al cerrarla el foco vuelve al Pokémon', () => {
    setup();
    const game = vi.fn();
    window.addEventListener('keydown', game);
    act(() => row('Brasa').focus());
    fireEvent.keyDown(row('Brasa'), { key: 'Enter' });
    const close = card().getByRole('button', { name: 'Cerrar' });
    act(() => close.focus());
    fireEvent.keyDown(close, { key: 'Enter' });
    expect(game).not.toHaveBeenCalled();
    fireEvent.click(close, { detail: 0 });
    expect(pinned()).toBeNull();
    expect(document.activeElement).toBe(row('Brasa'));
    window.removeEventListener('keydown', game);
  });

  test('con Intro pulsada no se abre y se cierra sin parar, ni le llega al juego', () => {
    const { asked } = setup();
    const game = vi.fn();
    window.addEventListener('keydown', game);
    act(() => row('Brasa').focus());
    fireEvent.keyDown(row('Brasa'), { key: 'Enter' });
    fireEvent.keyDown(row('Brasa'), { key: 'Enter', repeat: true });
    expect(pinned()).toBeTruthy();
    expect(asked()).toHaveLength(1);
    expect(game).not.toHaveBeenCalled();
    window.removeEventListener('keydown', game);
  });

  // Quien la fija con el ratón sigue jugando con el teclado: Intro suele ser Start.
  test('fijada con el ratón, las teclas siguen siendo del juego', () => {
    setup();
    const game = vi.fn();
    window.addEventListener('keydown', game);
    act(() => row('Brasa').focus());
    click(row('Brasa'));
    fireEvent.keyDown(row('Brasa'), { key: 'Enter' });
    expect(game).toHaveBeenCalledOnce();
    expect(pinned()).toBeTruthy();
    click(row('Brasa'));
    expect(document.activeElement).toBe(document.body);
    window.removeEventListener('keydown', game);
  });
});

describe('los movimientos', () => {
  test('salen los que le quedan, con el siguiente ya desplegado', () => {
    const { answer } = setup();
    click(row('Brasa'));
    expect(card().getByText('Leyendo los movimientos…')).toBeTruthy();
    answer();
    expect(levels()).toEqual(['Nv. 24', 'Nv. 42']);
    expect(card().getByRole('button', { name: /Rizo Defensa/ }).getAttribute('aria-expanded')).toBe('true');
    expect(card().getByText('Descripción 111.')).toBeTruthy();
    expect(card().queryByText('Descripción 53.')).toBeNull();
  });

  test('al pulsar uno se ven sus datos, y al pulsarlo otra vez se pliega', () => {
    const { answer } = setup();
    click(row('Brasa'));
    answer();
    const flame = card().getByRole('button', { name: /Lanzallamas/ });
    expect(within(flame).getByText('Fuego')).toBeTruthy();
    click(flame);
    const facts = Array.from(document.querySelectorAll('.learn-facts > div'), (d) => d.textContent);
    expect(facts).toEqual(['CategoríaEspecial', 'Potencia95', 'Precisión100', 'PP15']);
    expect(card().getByText('Descripción 53.')).toBeTruthy();
    click(flame);
    expect(card().queryByText(/^Descripción/)).toBeNull();
  });

  test('lo que no tiene potencia o precisión, con una raya', () => {
    const { answer } = setup();
    click(row('Brasa'));
    answer();
    expect(Array.from(document.querySelectorAll('.learn-facts > div'), (d) => d.textContent)).toEqual(['CategoríaEstado', 'Potencia—', 'Precisión—', 'PP40']);
  });

  test('los anteriores, con un botón', () => {
    const { answer } = setup();
    click(row('Brasa'));
    answer();
    click(card().getByRole('button', { name: 'Ver los anteriores (2)' }));
    expect(levels()).toEqual(['Nv. 24', 'Nv. 42', 'Nv. 1', 'Nv. 20']);
    click(card().getByRole('button', { name: 'Ocultar los anteriores' }));
    expect(levels()).toEqual(['Nv. 24', 'Nv. 42']);
  });

  test('al subir de nivel, el siguiente es otro', () => {
    const { answer, update } = setup();
    click(row('Brasa'));
    answer();
    update([{ ...quilava, level: 24 }]);
    expect(levels()).toEqual(['Nv. 42']);
    expect(card().getByText('Descripción 53.')).toBeTruthy();
  });

  test('si ya no aprende más, lo dice', () => {
    const { answer } = setup([{ ...quilava, level: 90 }]);
    click(row('Brasa'));
    answer();
    expect(card().getByText('Ya no aprende más movimientos por nivel.')).toBeTruthy();
    expect(card().getByRole('button', { name: 'Ver los anteriores (4)' })).toBeTruthy();
  });

  test('si no se pueden leer, lo dice', () => {
    const { answer } = setup();
    click(row('Brasa'));
    answer(null);
    expect(card().getByText('No se pueden leer los movimientos de este juego.')).toBeTruthy();
  });

  test('la respuesta de otro Pokémon, o la que no es una lista, no se enseña', () => {
    const { answer, send } = setup();
    click(row('Brasa'));
    answer([move(30, 53)], 74);
    send({ t: 'learnset', species: 156, form: 0, moves: 'x' });
    expect(card().getByText('Leyendo los movimientos…')).toBeTruthy();
  });

  test('si evoluciona con la tarjeta abierta, pide la lista de la nueva especie', () => {
    const { answer, asked, update } = setup();
    click(row('Brasa'));
    answer();
    update([{ ...quilava, species: 157 }]);
    expect(asked().at(-1)).toEqual({ t: 'learnset', species: 157, form: 0 });
    expect(card().getByText('Leyendo los movimientos…')).toBeTruthy();
  });

  test('en «Datos» está la tarjeta de siempre', () => {
    setup();
    click(row('Brasa'));
    click(card().getByRole('button', { name: 'Datos' }));
    expect(card().getByRole('rowheader', { name: 'Velocidad' })).toBeTruthy();
    expect(card().queryByText('Leyendo los movimientos…')).toBeNull();
  });
});

describe('lo que no se debe revelar', () => {
  test.each(['moves', 'level'] as const)('con «%s» oculto, el clic no la fija ni se anuncia', (field) => {
    setup([quilava], { hidden: [field] });
    fireEvent.mouseEnter(row('Brasa'));
    expect(screen.queryByText('Clic: ver movimientos')).toBeNull();
    click(row('Brasa'));
    expect(pinned()).toBeNull();
  });

  test('con otro dato oculto, sí', () => {
    setup([quilava], { hidden: ['ivs'] });
    click(row('Brasa'));
    expect(pinned()).toBeTruthy();
  });

  test('si se oculta con la tarjeta fija, se cierra', () => {
    const { update } = setup([quilava]);
    click(row('Brasa'));
    update([quilava], { hidden: ['level'] });
    expect(pinned()).toBeNull();
    update([quilava], {});
    expect(pinned()).toBeNull();
  });

  test('uno sin desvelar no se abre', () => {
    setup([quilava], { unseen: [0] });
    click(row('???'));
    expect(pinned()).toBeNull();
  });
});

test('el aviso sale con los movimientos, no con los datos, y como texto', () => {
  setup([quilava], { learnsetNote: 'Es <b>otro</b> juego' });
  click(row('Brasa'));
  expect(card().getByText('Es <b>otro</b> juego')).toBeTruthy();
  click(card().getByRole('button', { name: 'Datos' }));
  expect(card().queryByText('Es <b>otro</b> juego')).toBeNull();
});

/** Un canal que contesta la misma lista a lo que le pidan. */
const answering = () => {
  const listeners = new Set<(m: unknown) => void>();
  return {
    post: (m: object) => listeners.forEach((cb) => cb({ ...m, moves: LIST })),
    on: (cb: (m: unknown) => void) => (listeners.add(cb), { dispose: () => void listeners.delete(cb) }),
  };
};

test('la tarjeta abierta en un panel empieza por los datos, y los movimientos están en su pestaña', () => {
  render(<TabbedCard mon={quilava} level={22} learnsets={answering()} chart="star" onChart={() => {}} layout="inline" />);
  expect(screen.getByRole('table')).toBeTruthy();
  click(screen.getByRole('button', { name: 'Movimientos' }));
  expect(screen.queryByRole('table')).toBeNull();
  expect(screen.getByRole('list', { name: 'Por aprender' })).toBeTruthy();
});

describe('la tarjeta solo con movimientos', () => {
  const show = (from: number) => {
    const channel = answering();
    render(<MovesCard title="Quilava" species={156} from={from} learnsets={channel} onClose={() => {}} />);
  };
  const marked = () => card().queryAllByRole('img', { name: 'Por aprender' }).map((e) => e.closest('button')!.querySelector('.learn-level')!.textContent);

  test('la lista entera y por orden, con los que aprende después del nivel mínimo marcados y el primero desplegado', () => {
    show(20);
    expect(levels()).toEqual(['Nv. 1', 'Nv. 20', 'Nv. 24', 'Nv. 42']);
    expect(marked()).toEqual(['Nv. 24', 'Nv. 42']);
    expect(card().getByText('Marcados, los que aprende después del Nv. 20.')).toBeTruthy();
    expect(card().getByText('Descripción 111.')).toBeTruthy();
    expect(card().queryByRole('button', { name: 'Datos' })).toBeNull();
  });

  test('si no le queda ninguno, lo dice y no marca nada', () => {
    show(50);
    expect(card().getByText('Ya no aprende más movimientos por nivel.')).toBeTruthy();
    expect(marked()).toEqual([]);
    expect(levels()).toHaveLength(4);
  });
});

test('dos listas abiertas a la vez (un salvaje doble) se quedan cada una con su respuesta', () => {
  const channel = answering();
  render(<TabbedCard mon={quilava} level={22} learnsets={channel} chart="star" onChart={() => {}} layout="inline" />);
  render(<TabbedCard mon={geodude} level={16} learnsets={channel} chart="star" onChart={() => {}} layout="inline" />);
  for (const tab of screen.getAllByRole('button', { name: 'Movimientos' })) click(tab);
  expect(screen.getAllByRole('list', { name: 'Por aprender' })).toHaveLength(2);
  expect(screen.queryByText('Leyendo los movimientos…')).toBeNull();
});
