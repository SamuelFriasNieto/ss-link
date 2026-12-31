// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { Locale } from '@ss-link/core';
import { act } from 'react';
import { afterEach, expect, test } from 'vitest';
import type { ExpShareMsg, ExpShareRequest } from '../messages';
import { texts } from '../texts';
import { ExpShare } from './ExpShare';

afterEach(cleanup);

function open(locale: Locale = 'es') {
  const sent: unknown[] = [];
  let hear: (m: ExpShareMsg | ExpShareRequest) => void = () => {};
  render(<ExpShare locale={locale} channel={{ post: (m) => void sent.push(m), on: (cb) => ((hear = cb), { dispose() {} }) }} />);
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

test("si el motivo ya acaba en punto, como «Points d'Exp.», no le pone otro", () => {
  const s = open();
  s.hear({ percent: 0, reason: texts.fr.unsupported });
  expect(screen.getByText("Ce jeu ne permet pas de partager les Points d'Exp.")).toBeTruthy();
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

test('en español, el tope con su líder y su nivel', () => {
  const s = open();
  s.hear({ percent: 0, reason: null, cap: { leader: 'Pegaso', level: 13, limit: 13, offset: 0 } });
  expect(screen.getByText('Siguiente líder: Pegaso, Nv. 13 · Tu tope: Nv. 13')).toBeTruthy();
  s.hear({ percent: 0, reason: null, cap: { leader: 'Pegaso', level: 13, limit: null, offset: null } });
  expect(screen.getByText('Siguiente líder: Pegaso, Nv. 13 · Sin tope')).toBeTruthy();
});

test('en inglés, todo sale en inglés', () => {
  const s = open('en');
  s.hear({ percent: 0, reason: null, cap: { leader: 'Falkner', level: 13, limit: 13, offset: 0 } });
  expect(screen.getByRole('heading').textContent).toBe('Your team');
  expect(Array.from(screen.getByLabelText<HTMLSelectElement>('Exp. Points for the rest of the team').options, (o) => o.textContent)).toEqual([
    'Off',
    '50%',
    '60%',
    '70%',
    '80%',
    '90%',
    '100%',
  ]);
  expect(screen.getByRole('checkbox', { name: 'Level cap' })).toBeTruthy();
  expect(screen.getByLabelText('Offset')).toBeTruthy();
  expect(screen.getByText('Next leader: Falkner, Lv. 13 · Your cap: Lv. 13')).toBeTruthy();
  s.hear({ percent: 0, reason: null, cap: { leader: 'Falkner', level: 13, limit: null, offset: null } });
  expect(screen.getByText('Next leader: Falkner, Lv. 13 · No cap')).toBeTruthy();
});
