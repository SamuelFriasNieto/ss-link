// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { Locale } from '@ss-link/core';
import { act } from 'react';
import { afterEach, expect, test } from 'vitest';
import type { InstantTextMsg, InstantTextRequest } from '../messages';
import { InstantText } from './InstantText';

afterEach(cleanup);

function open(locale: Locale = 'es') {
  const sent: unknown[] = [];
  let hear: (m: InstantTextMsg | InstantTextRequest) => void = () => {};
  render(<InstantText locale={locale} channel={{ post: (m) => void sent.push(m), on: (cb) => ((hear = cb), { dispose() {} }) }} />);
  return { sent, hear: (m: InstantTextMsg) => act(() => hear(m)), box: () => screen.getByLabelText<HTMLInputElement>('Texto instantáneo') };
}

test('al abrirse pregunta cómo está, y hasta saberlo no deja cambiarlo', () => {
  const s = open();
  expect(s.sent).toEqual([{ t: 'get' }]);
  expect(s.box().disabled).toBe(true);
  s.hear({ on: true, reason: null });
  expect([s.box().disabled, s.box().checked]).toEqual([false, true]);
});

test('manda lo elegido', () => {
  const s = open();
  s.hear({ on: false, reason: null });
  fireEvent.click(s.box());
  expect(s.sent.at(-1)).toEqual({ t: 'set', on: true });
});

test('si no se puede, dice por qué y no deja elegir', () => {
  const s = open();
  s.hear({ on: true, reason: 'Este juego no permite el texto instantáneo' });
  expect(s.box().disabled).toBe(true);
  expect(screen.getByText('Este juego no permite el texto instantáneo.')).toBeTruthy();
});

test('en inglés, todo sale en inglés', () => {
  open('en');
  expect(screen.getByRole('heading').textContent).toBe('Text');
  expect(screen.getByLabelText('Instant text')).toBeTruthy();
  expect(screen.getByText(/^The game's messages appear all at once/)).toBeTruthy();
});
