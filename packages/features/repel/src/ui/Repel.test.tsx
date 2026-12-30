// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { Locale } from '@ss-link/core';
import { act } from 'react';
import { afterEach, expect, test } from 'vitest';
import type { RepelMsg, RepelRequest } from '../messages';
import { Repel } from './Repel';

afterEach(cleanup);

function open(locale: Locale = 'es') {
  const shown: string[] = [];
  const sent: unknown[] = [];
  let hear: (m: RepelMsg | RepelRequest) => void = () => {};
  render(
    <Repel locale={locale} channel={{ post: (m) => void sent.push(m), on: (cb) => ((hear = cb), { dispose() {} }) }} shows={(what) => void shown.push(what)} />,
  );
  const select = () => screen.getByLabelText<HTMLSelectElement>(locale === 'en' ? 'Repel' : 'Repelente');
  return { shown, sent, hear: (m: RepelMsg) => act(() => hear(m)), select, box: () => select().closest('label')! };
}

test('al abrirse pregunta cómo está, y hasta saberlo no deja cambiarlo', () => {
  const s = open();
  expect(s.sent).toEqual([{ t: 'get' }]);
  expect(s.select().disabled).toBe(true);
  s.hear({ mode: 'weak', reason: null });
  expect([s.select().disabled, s.select().value]).toEqual([false, 'weak']);
});

test('ofrece los tres modos y manda el elegido', () => {
  const s = open();
  s.hear({ mode: 'off', reason: null });
  expect(Array.from(s.select().options, (o) => o.textContent)).toEqual(['No', 'Débiles', 'Todos']);
  fireEvent.change(s.select(), { target: { value: 'all' } });
  expect(s.sent.at(-1)).toEqual({ t: 'set', mode: 'all' });
});

test('siempre a la vista en cuanto se sabe cómo está, y marcado mientras está puesto', () => {
  const s = open();
  expect(s.shown).toEqual(['nothing']);
  s.hear({ mode: 'off', reason: null });
  expect(s.shown.at(-1)).toBe('some');
  expect(s.box().className).toBe('repel');
  s.hear({ mode: 'weak', reason: null });
  expect(s.box().className).toBe('repel on');
});

test('si no se puede, dice por qué y no deja elegir', () => {
  const s = open();
  s.hear({ mode: 'off', reason: 'Este juego no permite el repelente constante' });
  expect(s.select().disabled).toBe(true);
  expect(s.box().title).toBe('Este juego no permite el repelente constante');
});

test('en inglés, el nombre, los modos y la ayuda salen en inglés', () => {
  const s = open('en');
  s.hear({ mode: 'off', reason: null });
  expect(s.box().querySelector('span')!.textContent).toBe('Repel');
  expect(Array.from(s.select().options, (o) => o.textContent)).toEqual(['Off', 'Weak', 'All']);
  expect(s.box().title).toMatch(/^Constant Repel\nWeak: .*\nAll: /);
});
