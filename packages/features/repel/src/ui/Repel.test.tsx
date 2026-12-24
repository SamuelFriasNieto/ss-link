// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { act } from 'react';
import { afterEach, expect, test } from 'vitest';
import type { RepelMsg, RepelRequest } from '../messages';
import { Repel } from './Repel';

afterEach(cleanup);

function open() {
  const sent: unknown[] = [];
  let hear: (m: RepelMsg | RepelRequest) => void = () => {};
  render(<Repel channel={{ post: (m) => void sent.push(m), on: (cb) => ((hear = cb), { dispose() {} }) }} />);
  const select = () => screen.getByLabelText<HTMLSelectElement>('Repelente');
  return { sent, hear: (m: RepelMsg) => act(() => hear(m)), select, box: () => select().closest('label')! };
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

test('se ve marcado mientras está puesto', () => {
  const s = open();
  s.hear({ mode: 'off', reason: null });
  expect(s.box().classList.contains('on')).toBe(false);
  s.hear({ mode: 'all', reason: null });
  expect(s.box().classList.contains('on')).toBe(true);
});

test('si no se puede, dice por qué y no deja elegir', () => {
  const s = open();
  s.hear({ mode: 'off', reason: 'Este juego no permite el repelente constante' });
  expect(s.select().disabled).toBe(true);
  expect(s.box().title).toBe('Este juego no permite el repelente constante');
});
