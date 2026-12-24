// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { act } from 'react';
import { afterEach, expect, test } from 'vitest';
import type { ExpShareMsg, ExpShareRequest } from '../messages';
import { ExpShare } from './ExpShare';

afterEach(cleanup);

function open() {
  const sent: unknown[] = [];
  let hear: (m: ExpShareMsg | ExpShareRequest) => void = () => {};
  render(<ExpShare channel={{ post: (m) => void sent.push(m), on: (cb) => ((hear = cb), { dispose() {} }) }} />);
  return { sent, hear: (m: ExpShareMsg) => act(() => hear(m)), select: () => screen.getByLabelText<HTMLSelectElement>('Experiencia para el resto del equipo') };
}

test('al abrirse pregunta cómo está, y hasta saberlo no deja cambiarlo', () => {
  const s = open();
  expect(s.sent).toEqual([{ t: 'get' }]);
  expect(s.select().disabled).toBe(true);
  s.hear({ percent: 70, reason: null });
  expect([s.select().disabled, s.select().value]).toEqual([false, '70']);
});

test('ofrece apagado y de 50 a 100 %, y manda lo elegido', () => {
  const s = open();
  s.hear({ percent: 0, reason: null });
  expect(Array.from(s.select().options, (o) => o.textContent)).toEqual(['Apagado', '50 %', '60 %', '70 %', '80 %', '90 %', '100 %']);
  fireEvent.change(s.select(), { target: { value: '50' } });
  expect(s.sent.at(-1)).toEqual({ t: 'set', percent: 50 });
});

test('si no se puede, dice por qué y no deja elegir', () => {
  const s = open();
  s.hear({ percent: 50, reason: 'Esta versión del juego no permite repartir la experiencia' });
  expect(s.select().disabled).toBe(true);
  expect(screen.getByText('Esta versión del juego no permite repartir la experiencia.')).toBeTruthy();
});

test('solo ofrece el tope con tabla y envía el desfase', () => {
  const s = open();
  s.hear({ percent: 0, reason: null });
  expect(screen.queryByLabelText('Tope de nivel')).toBeNull();
  s.hear({ percent: 0, reason: null, cap: { leader: 'Lance', level: 50, limit: 53, offset: 3 } });
  expect(screen.getByText(/Lance.*50.*53/)).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Desfase'), { target: { value: '-10' } });
  expect(s.sent.at(-1)).toEqual({ t: 'cap', offset: -10 });
});

test('al activar el tope se parte del siguiente líder sin desfase', () => {
  const s = open();
  s.hear({ percent: 0, reason: null, cap: { leader: 'Pegaso', level: 13, limit: null, offset: null } });
  const cap = screen.getByRole<HTMLInputElement>('checkbox', { name: 'Tope de nivel' });
  expect(cap.checked).toBe(false);
  fireEvent.click(cap);
  expect(s.sent.at(-1)).toEqual({ t: 'cap', offset: 0 });
  s.hear({ percent: 0, reason: null, cap: { leader: 'Pegaso', level: 13, limit: 13, offset: 0 } });
  fireEvent.click(cap);
  expect(s.sent.at(-1)).toEqual({ t: 'cap', offset: null });
});
