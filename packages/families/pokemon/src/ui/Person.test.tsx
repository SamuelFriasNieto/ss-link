// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { partyMon } from '../testing';
import { Person } from './Person';

afterEach(cleanup);

const channel = () => ({ post: vi.fn(), on: () => ({ dispose() {} }) });
const mons = [
  partyMon({ pid: 1, species: 155, nickname: 'Fuego', level: 7, hp: 22, maxHp: 24 }),
  partyMon({ pid: 2, species: 16, nickname: 'Pidgey', level: 5, hp: 0, maxHp: 18 }),
];
const minis = () => Array.from(document.querySelectorAll('.mini-mon'));

test('el nombre, el sitio y el equipo en miniatura, con los PS de cada uno', () => {
  const ch = channel();
  render(<Person locale="es" name="Ana" where="Ciudad Malva" mons={mons} active={[1]} channel={ch} />);
  expect(screen.getByText('Ana')).toBeTruthy();
  expect(screen.getByText('Ciudad Malva')).toBeTruthy();
  expect(minis().map((m) => m.getAttribute('title'))).toEqual(['Fuego, Nv. 7', 'Pidgey, Nv. 5']);
  expect(minis().map((m) => m.className)).toEqual(['mini-mon', 'mini-mon fainted active']);
  expect(screen.getByRole('meter', { name: 'PS 22 de 24' })).toBeTruthy();
  expect(ch.post).toHaveBeenCalledTimes(1); // los dibujos se piden una vez, también el de su cara
});

test('de un huevo no se dicen ni el nivel ni los PS', () => {
  render(<Person locale="es" name="Ana" mons={[{ ...mons[0], egg: true }]} channel={channel()} />);
  expect(minis()[0].getAttribute('title')).toBe('Huevo');
  expect(screen.queryByRole('meter')).toBeNull();
});

test('sin equipo, su inicial; y si no hay nada que abrir, no es un botón', () => {
  const { container } = render(<Person locale="es" name="ana" where="Sin juego" />);
  expect(container.querySelector('.person-face')!.textContent).toBe('A');
  expect(screen.queryByRole('button')).toBeNull();
});

test('en una línea, sin las miniaturas', () => {
  render(<Person locale="es" name="Ana" where="Ciudad Malva" mons={mons} channel={channel()} compact />);
  expect(minis()).toHaveLength(0);
  expect(screen.getByText('Ciudad Malva')).toBeTruthy();
});

test('al pulsar su nombre avisa; abierto, enseña lo de dentro en vez de las miniaturas', () => {
  const toggle = vi.fn();
  const row = (open: boolean) => (
    <Person locale="es" name="Ana" mons={mons} channel={channel()} open={open} onToggle={toggle} below={<p>siempre</p>}>
      <p>dentro</p>
    </Person>
  );
  const { rerender } = render(row(false));
  const button = screen.getByRole('button', { name: 'Ana' });
  expect(button.getAttribute('aria-expanded')).toBe('false');
  expect(screen.queryByText('dentro')).toBeNull();
  expect(screen.getByText('siempre')).toBeTruthy();
  fireEvent.click(button);
  fireEvent.click(minis()[0]);
  fireEvent.click(document.querySelector('.person-arrow')!);
  expect(toggle).toHaveBeenCalledTimes(3);
  rerender(row(true));
  expect(button.getAttribute('aria-expanded')).toBe('true');
  expect(screen.getByText('dentro')).toBeTruthy();
  expect(minis()).toHaveLength(0);
});

test('una flecha dice que se puede abrir, también en una línea; sin nada que abrir, no sale', () => {
  const row = (onToggle?: () => void, compact = false) => (
    <Person locale="es" name="Ana" mons={mons} channel={channel()} onToggle={onToggle} compact={compact} />
  );
  const { container, rerender } = render(row(() => {}));
  const arrows = () => container.querySelectorAll('.person-arrow');
  expect(arrows()).toHaveLength(1);
  expect(arrows()[0].getAttribute('aria-hidden')).toBe('true'); // ya lo dice el botón con aria-expanded
  rerender(row(() => {}, true));
  expect(arrows()).toHaveLength(1);
  rerender(row());
  expect(arrows()).toHaveLength(0);
});

test('al abrirse se desplaza hasta verse entera: puede ser la última de la lista', () => {
  const scroll = vi.fn();
  Element.prototype.scrollIntoView = scroll;
  const row = (open: boolean) => <Person locale="es" name="Ana" open={open} onToggle={() => {}} />;
  const { rerender } = render(row(false));
  expect(scroll).not.toHaveBeenCalled();
  rerender(row(true));
  expect(scroll).toHaveBeenCalledWith({ block: 'nearest' });
  delete (Element.prototype as Partial<Element>).scrollIntoView;
});
