// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import { PokeBallMark } from './PokeBallMark';

afterEach(cleanup);

test('capturado: una Poké Ball llena, con su nombre para quien no la ve', () => {
  render(<PokeBallMark locale="es" dex="caught" />);
  const mark = screen.getByRole('img', { name: 'Capturado' });
  expect(mark.getAttribute('class')).toBe('dex-mark dex-caught');
});

test('visto, sin capturar: la Poké Ball hueca', () => {
  render(<PokeBallMark locale="es" dex="seen" />);
  const mark = screen.getByRole('img', { name: 'Visto' });
  expect(mark.getAttribute('class')).toBe('dex-mark dex-seen');
});
