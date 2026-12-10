// @vitest-environment jsdom
import { act, render, screen } from '@testing-library/react';
import { beforeEach, expect, test } from 'vitest';
import type { SslinkApi } from '../../src/preload/preload';
import { App } from '../../src/renderer/App';

let crashed: (code: number) => void = () => {};

beforeEach(() => {
  HTMLCanvasElement.prototype.getContext = (() => null) as never;
  const api: SslinkApi = {
    pickRom: async () => null,
    lastRom: async () => null,
    loadRom: async () => {},
    onEngineCrashed: (cb) => void (crashed = cb),
    onAutoload: () => {},
  };
  window.sslink = api;
});

test('si el motor cae, la ventana lo dice y se puede volver a cargar', async () => {
  render(<App />);
  await act(async () => crashed(3221225477));
  expect(screen.getByText(/El motor se ha cerrado inesperadamente \(código 3221225477\)/)).toBeTruthy();
  expect(screen.getByText('Cargar ROM')).toBeTruthy();
});
