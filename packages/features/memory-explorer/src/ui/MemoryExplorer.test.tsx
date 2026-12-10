// @vitest-environment jsdom
import type { UiChannel } from '@ss-link/core';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import type { ExplorerCmd, ExplorerMsg } from '../messages';
import { fieldRefSnippet, MemoryExplorer } from './MemoryExplorer';

afterEach(cleanup);

function channel() {
  let cb: (m: ExplorerMsg) => void = () => {};
  const sent: ExplorerCmd[] = [];
  const ch: UiChannel<ExplorerCmd | ExplorerMsg> = {
    post: (m) => void sent.push(m as ExplorerCmd),
    on: (f) => ((cb = f as (m: ExplorerMsg) => void), { dispose: () => (cb = () => {}) }),
  };
  return { ch, sent, receive: (m: ExplorerMsg) => act(() => cb(m)) };
}

describe('fieldRefSnippet', () => {
  test('dirección fija en hexadecimal', () => {
    expect(JSON.parse(fieldRefSnippet(0x0211186c, [], 16))).toEqual({ base: '0x0211186C', offsets: [], type: 'u16' });
  });

  test('cadena de punteros', () => {
    expect(JSON.parse(fieldRefSnippet(0x02101d40, [0x2c, 0x4], 32))).toEqual({ base: '0x02101D40', offsets: ['0x2C', '0x4'], type: 'u32' });
  });
});

describe('MemoryExplorer', () => {
  test('"Nueva búsqueda" pide empezar con el ancho elegido', () => {
    const { ch, sent } = channel();
    render(<MemoryExplorer channel={ch} />);
    fireEvent.click(screen.getByText('Nueva búsqueda'));
    expect(sent).toEqual([{ t: 'start', width: 16 }]);
  });

  test('"Ha subido" con cantidad envía el filtro', () => {
    const { ch, sent } = channel();
    render(<MemoryExplorer channel={ch} />);
    fireEvent.change(screen.getByPlaceholderText('en (opcional)'), { target: { value: '1' } });
    fireEvent.click(screen.getByText('Ha subido'));
    expect(sent).toEqual([{ t: 'apply', filter: { kind: 'increased', by: 1 } }]);
  });

  test('muestra los candidatos que llegan del motor', () => {
    const { ch, receive } = channel();
    render(<MemoryExplorer channel={ch} />);
    receive({ t: 'count', count: 1, candidates: [{ addr: 0x0227d478, value: 695, previous: 694 }] });
    expect(screen.getByText('1 candidatos')).toBeTruthy();
    expect(screen.getByText('0x0227D478')).toBeTruthy();
    expect(screen.getByText('695')).toBeTruthy();
  });

  test('"Punteros" de un candidato los pide al motor', () => {
    const { ch, sent, receive } = channel();
    render(<MemoryExplorer channel={ch} />);
    receive({ t: 'count', count: 1, candidates: [{ addr: 0x0227d478, value: 695, previous: 694 }] });
    fireEvent.click(screen.getByText('Punteros'));
    expect(sent).toEqual([{ t: 'pointers', target: 0x0227d478 }]);
  });
  test('un aviso de la interfaz no lo borra el refresco periódico, solo la siguiente acción', () => {
    const { ch, receive } = channel();
    render(<MemoryExplorer channel={ch} />);
    receive({ t: 'count', count: 3, candidates: [] });
    fireEvent.click(screen.getByText('Igual a')); // sin valor
    expect(screen.getByText('Escribe un valor')).toBeTruthy();
    receive({ t: 'count', count: 3, candidates: [] }); // refresco cada 6 fotogramas
    expect(screen.getByText('Escribe un valor')).toBeTruthy();
    fireEvent.click(screen.getByText('Ha cambiado'));
    expect(screen.queryByText('Escribe un valor')).toBeNull();
  });
});
