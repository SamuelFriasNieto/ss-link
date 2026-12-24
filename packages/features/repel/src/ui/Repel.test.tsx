// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { act } from 'react';
import { afterEach, expect, test } from 'vitest';
import { testSlot } from '@ss-link/family-pokemon/ui/testing';
import type { RepelMsg, RepelRequest } from '../messages';
import { Repel } from './Repel';

afterEach(cleanup);

function open(card = true) {
  const { slot, opened } = testSlot(card);
  const sent: unknown[] = [];
  let hear: (m: RepelMsg | RepelRequest) => void = () => {};
  render(<Repel channel={{ post: (m) => void sent.push(m), on: (cb) => ((hear = cb), { dispose() {} }) }} slot={slot} />);
  const select = () => screen.getByLabelText<HTMLSelectElement>('Repelente');
  return { opened, sent, hear: (m: RepelMsg) => act(() => hear(m)), select, box: () => select().closest('label')! };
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

test('mientras está puesto se ve en la tira, sin abrir nada; pulsarlo abre la tarjeta', () => {
  const s = open(false);
  s.hear({ mode: 'off', reason: null });
  expect(screen.queryByRole('button')).toBeNull();
  s.hear({ mode: 'weak', reason: null });
  fireEvent.click(screen.getByRole('button', { name: 'Repelente: débiles' }));
  expect(s.opened).toEqual([true]);
});

test('si no se puede, dice por qué y no deja elegir', () => {
  const s = open();
  s.hear({ mode: 'off', reason: 'Este juego no permite el repelente constante' });
  expect(s.select().disabled).toBe(true);
  expect(s.box().title).toBe('Este juego no permite el repelente constante');
});
