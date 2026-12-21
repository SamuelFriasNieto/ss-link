// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { resetEvYieldsForTests } from './testing';
import { EV_YIELDS_STORAGE_KEY, useEvYields } from './useEvYields';

beforeEach(resetEvYieldsForTests);
afterEach(() => {
  cleanup();
  localStorage.clear();
});

function Probe({ label }: { label: string }) {
  const [on, set] = useEvYields();
  return <button onClick={() => set(!on)}>{`${label}:${on ? 'sí' : 'no'}`}</button>;
}

describe('enseñar los puntos de esfuerzo', () => {
  test('de fábrica, sí', () => {
    render(<Probe label="a" />);
    expect(screen.getByRole('button').textContent).toBe('a:sí');
  });

  test('la elección es una para toda la ventana y se guarda', () => {
    render(
      <>
        <Probe label="a" />
        <Probe label="b" />
      </>,
    );
    fireEvent.click(screen.getByText('a:sí'));
    expect(screen.getByText('b:no')).toBeTruthy();
    expect(localStorage.getItem(EV_YIELDS_STORAGE_KEY)).toBe('false');
  });

  test('lo guardado se respeta al abrir', () => {
    localStorage.setItem(EV_YIELDS_STORAGE_KEY, 'false');
    render(<Probe label="a" />);
    expect(screen.getByText('a:no')).toBeTruthy();
  });

  test('algo guardado que no se entiende vale como de fábrica', () => {
    localStorage.setItem(EV_YIELDS_STORAGE_KEY, 'quizá');
    render(<Probe label="a" />);
    expect(screen.getByText('a:sí')).toBeTruthy();
  });

  test('sin almacenamiento, sí, y se puede cambiar igual', () => {
    const original = Object.getOwnPropertyDescriptor(window, 'localStorage')!;
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      get() {
        throw new Error('sin almacenamiento');
      },
    });
    try {
      render(<Probe label="a" />);
      fireEvent.click(screen.getByText('a:sí'));
      expect(screen.getByText('a:no')).toBeTruthy();
    } finally {
      Object.defineProperty(window, 'localStorage', original);
      vi.restoreAllMocks();
    }
  });
});
