// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Sprite } from '../capabilities';
import type { PartyMon } from '../gen4/pk4';
import type { NamesRequest } from '../names';
import { itemName } from '../item';
import { lookOf, spriteKey, type SpriteMsg, type SpriteRequest } from '../sprites';
import { partyMon } from '../testing';
import { toWirePartyMon } from '../wire';
import { resetGameNamesForTests } from './testing';
import { CHART_STORAGE_KEY, PartyList, useChartKind } from './PartyList';

/** Lo pintado en los lienzos: jsdom no sabe pintar. */
let painted: { canvas: HTMLCanvasElement; data: number[] }[] = [];
beforeEach(() => {
  painted = [];
  HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement) {
    return { putImageData: (image: { data: Uint8ClampedArray }) => painted.push({ canvas: this, data: [...image.data] }) };
  } as never;
  vi.stubGlobal(
    'ImageData',
    class {
      constructor(
        readonly data: Uint8ClampedArray,
        readonly width: number,
        readonly height: number,
      ) {}
    },
  );
});
beforeEach(resetGameNamesForTests);
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
});

/** El canal de la funcionalidad, con lo que se le pide a la lógica y lo que contesta. */
function channel() {
  const asked: SpriteRequest[] = []; // las de sprites
  const all: (SpriteRequest | NamesRequest)[] = []; // todas
  const listeners = new Set<(m: unknown) => void>();
  return {
    ch: { post: (m: SpriteRequest | NamesRequest) => void (all.push(m), m.t === 'sprites' && asked.push(m)), on: (cb: (m: unknown) => void) => (listeners.add(cb), { dispose: () => void listeners.delete(cb) }) },
    asked,
    all,
    answer: (m: SpriteMsg | object) => act(() => listeners.forEach((cb) => cb(m))),
    listeners,
  };
}
const { ch: quiet } = channel();

const gator = partyMon({
  pid: 3,
  species: 160,
  nickname: 'Gator',
  level: 50,
  hp: 100,
  maxHp: 231,
  stats: { hp: 231, atk: 185, def: 142, spa: 98, spd: 120, spe: 160 },
  ivs: { hp: 31, atk: 28, def: 20, spa: 15, spd: 31, spe: 31 },
  evs: { hp: 4, atk: 252, def: 0, spa: 0, spd: 0, spe: 252 },
});
const egg: PartyMon = { ...gator, pid: 4, species: 175, nickname: 'HUEVO', egg: true };
const image = (n: number): Sprite => ({ width: 1, height: 1, rgba: new Uint8Array([n, n, n, 255]) });

const cell = (name: string) => screen.getByText(name).closest('li')!;
const hover = (name: string) => fireEvent.mouseEnter(cell(name));
const card = () => within(screen.getByRole('tooltip'));

describe('un equipo', () => {
  test('cada Pokémon es una fila con su mote, su nivel, el objeto que lleva y sus PS, en barra y en número', () => {
    render(<PartyList mons={[{ ...gator, item: 249 }]} channel={quiet} />);
    expect(within(cell('Gator')).getByText('Nv. 50')).toBeTruthy();
    expect(within(cell('Gator')).getByText('Carbón').title).toBe('Carbón'); // si no cabe, se lee al pasar el ratón
    expect(within(cell('Gator')).getByText('100/231')).toBeTruthy();
    const hp = within(cell('Gator')).getByRole<HTMLMeterElement>('meter', { name: 'PS 100 de 231' });
    expect([hp.value, hp.min, hp.max]).toEqual([100, 0, 231]);
  });

  // Como en el juego: verde con más de la mitad, amarilla con más de un quinto y roja con el resto. En `<meter>`, el valor
  // que está justo en un límite tiene el color de arriba.
  test.each([
    [26, 50, 'verde'],
    [25, 50, 'amarilla'],
    [11, 50, 'amarilla'],
    [10, 50, 'roja'],
    [28, 55, 'verde'],
    [27, 55, 'amarilla'],
    [1, 1, 'verde'], // Shedinja
  ])('con %i de %i PS, la barra es %s', (hp, maxHp, color) => {
    render(<PartyList mons={[{ ...gator, hp, maxHp }]} channel={quiet} />);
    const bar = screen.getByRole<HTMLMeterElement>('meter');
    expect(bar.optimum).toBe(maxHp);
    expect(bar.value >= bar.high ? 'verde' : bar.value >= bar.low ? 'amarilla' : 'roja').toBe(color);
  });

  test('sin objeto, o con uno que no se conoce, su sitio queda vacío', () => {
    render(<PartyList mons={[gator, { ...gator, nickname: 'Otro', item: 9999 }]} channel={quiet} />);
    for (const name of ['Gator', 'Otro']) expect(cell(name).querySelector('.mon-item')!.textContent).toBe('');
  });

  test('al pasar el ratón sale su tarjeta, con mote, especie, nivel y PS arriba', () => {
    render(<PartyList mons={[gator]} channel={quiet} />);
    hover('Gator');
    expect(card().getByText('Gator (Feraligatr) · Nv. 50 · PS 100/231')).toBeTruthy();
    expect(card().getByText('Naturaleza Firme')).toBeTruthy();
  });

  // Al abrir a alguien en la sala, la lista aparece debajo del ratón: el navegador avisa, pero nadie lo ha movido.
  test('si es la lista la que se pone bajo el ratón, la tarjeta espera a que se mueva', () => {
    render(<PartyList mons={[gator]} channel={quiet} />);
    const item = screen.getByRole('listitem');
    fireEvent.mouseMove(document.body, { clientX: 5, clientY: 5 });
    fireEvent.mouseEnter(item, { clientX: 5, clientY: 5 });
    expect(screen.queryByRole('tooltip')).toBeNull();
    fireEvent.mouseMove(item, { clientX: 6, clientY: 5 });
    expect(screen.getByRole('tooltip')).toBeTruthy();
  });

  test('al cerrar la tarjeta fija, mover el ratón dentro de la fila no saca la otra', () => {
    render(<PartyList mons={[gator]} channel={quiet} learnsets={quiet as never} />);
    const item = screen.getByRole('listitem');
    fireEvent.mouseEnter(item, { clientX: 50, clientY: 50 });
    fireEvent.click(item);
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }));
    fireEvent.mouseMove(item, { clientX: 51, clientY: 50 });
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  test('un huevo pone «Huevo», sin nivel, sin objeto, sin PS y sin tarjeta', () => {
    render(<PartyList mons={[{ ...egg, item: 249 }]} channel={quiet} />);
    hover('Huevo');
    fireEvent.focus(cell('Huevo'));
    expect(screen.queryByRole('tooltip')).toBeNull();
    expect(cell('Huevo').textContent).toBe('Huevo');
    expect(screen.queryByRole('meter')).toBeNull();
  });

  test('el equipo de un amigo se ve igual que el propio', () => {
    render(<PartyList mons={[toWirePartyMon({ ...gator, item: 234 }), toWirePartyMon(egg)]} channel={quiet} />);
    expect(cell('Huevo')).toBeTruthy();
    expect(within(cell('Gator')).getByText('Restos')).toBeTruthy();
    hover('Gator');
    expect(card().getByText('Naturaleza Firme')).toBeTruthy();
  });

  test('de un amigo con una versión anterior de la app no hay tarjeta, pero sí qué Pokémon es', () => {
    const old = toWirePartyMon(gator);
    delete old.details;
    render(<PartyList mons={[old]} channel={quiet} />);
    hover('Gator');
    expect(screen.queryByRole('tooltip')).toBeNull();
    expect(cell('Gator').title).toBe('Gator (Feraligatr) · Nv. 50 · PS 100/231');
  });
});

describe('los nombres de la ROM (ADR 0042)', () => {
  const armed = partyMon({ ...gator, item: 1, moves: [{ id: 33, pp: 35 }], ability: 51 });
  test('al montarse pide los nombres, una vez', () => {
    const { ch, all } = channel();
    const { rerender } = render(<PartyList mons={[gator]} channel={ch} />);
    rerender(<PartyList mons={[gator, egg]} channel={ch} />);
    expect(all.filter((m) => m.t === 'names')).toEqual([{ t: 'names' }]);
  });

  test('el objeto sale con el nombre de la ROM cuando llega', () => {
    const { ch, answer } = channel();
    render(<PartyList mons={[armed]} channel={ch} />);
    expect(cell('Gator').querySelector('.mon-item')?.textContent).toBe(itemName(1));
    answer({ t: 'names', moves: null, abilities: null, items: ['', 'Objeto de la ROM'] });
    expect(cell('Gator').querySelector('.mon-item')?.textContent).toBe('Objeto de la ROM');
  });

  test('la tarjeta usa el nombre de movimiento de la ROM', () => {
    const { ch, answer } = channel();
    render(<PartyList mons={[armed]} channel={ch} />);
    const moves = Array.from({ length: 40 }, () => '');
    moves[33] = 'Embestida ROM';
    answer({ t: 'names', moves, abilities: null, items: null });
    hover('Gator');
    expect(card().getByText('Embestida ROM')).toBeTruthy();
  });
});

describe('los sprites (ADR 0035)', () => {
  test('pide los que le faltan, cada uno una vez, y los pinta cuando llegan', () => {
    const { ch, asked, answer } = channel();
    const { rerender } = render(<PartyList mons={[gator, { ...gator, pid: 9, nickname: 'Otro' }]} channel={ch} />);
    expect(asked).toEqual([{ t: 'sprites', looks: [lookOf(gator)] }]); // dos iguales, un sprite
    expect(document.querySelector('canvas')).toBeNull();

    answer({ t: 'sprite', key: spriteKey(lookOf(gator)), sprite: image(7) });
    expect(painted.map((p) => p.data)).toEqual([
      [7, 7, 7, 255],
      [7, 7, 7, 255],
    ]);
    expect(cell('Gator').querySelector('canvas')).toBeTruthy();

    // El equipo llega otra vez cada poco: ni se vuelve a pedir ni se vuelve a pintar.
    rerender(<PartyList mons={[{ ...gator, hp: 99 }]} channel={ch} />);
    expect(asked).toHaveLength(1);
    expect(painted).toHaveLength(2);
    rerender(<PartyList mons={[gator, egg]} channel={ch} />);
    expect(asked[1]).toEqual({ t: 'sprites', looks: [lookOf(egg)] });
  });

  // La especie y la forma de un amigo las dice él: guardarlo todo crecería sin límite.
  test('solo guarda los de quien está en el equipo: si vuelve, lo pide otra vez', () => {
    const { ch, asked, answer } = channel();
    const { rerender } = render(<PartyList mons={[gator]} channel={ch} />);
    answer({ t: 'sprite', key: spriteKey(lookOf(gator)), sprite: image(7) });
    rerender(<PartyList mons={[egg]} channel={ch} />);
    rerender(<PartyList mons={[gator]} channel={ch} />);
    expect(document.querySelector('canvas')).toBeNull();
    expect(asked.map((r) => r.looks)).toEqual([[lookOf(gator)], [lookOf(egg)], [lookOf(gator)]]);
    answer({ t: 'sprite', key: spriteKey(lookOf(gator)), sprite: image(7) });
    expect(document.querySelector('canvas')).toBeTruthy();
  });

  test('si no hay sprite, la celda sale igual, sin imagen', () => {
    const { ch, answer } = channel();
    render(<PartyList mons={[gator]} channel={ch} />);
    answer({ t: 'sprite', key: spriteKey(lookOf(gator)), sprite: null });
    expect(document.querySelector('canvas')).toBeNull();
    expect(within(cell('Gator')).getByText('Nv. 50')).toBeTruthy();
  });

  test('no hace caso de los demás mensajes de la funcionalidad, y al desmontarse deja de escuchar', () => {
    const { ch, answer, listeners } = channel();
    const { unmount } = render(<PartyList mons={[gator]} channel={ch} />);
    answer({ party: { reason: 'x' } });
    expect(document.querySelector('canvas')).toBeNull();
    unmount();
    expect(listeners.size).toBe(0);
  });
});

describe('estrella o barras', () => {
  test('la elección es la misma en todas las listas, y se guarda con la clave de siempre', () => {
    render(
      <>
        <PartyList mons={[gator]} channel={quiet} />
        <PartyList mons={[{ ...gator, nickname: 'De un amigo' }]} channel={quiet} />
      </>,
    );
    hover('Gator');
    fireEvent.click(card().getByRole('button', { name: 'Barras' }));
    expect(CHART_STORAGE_KEY).toBe('status-panel.chart'); // la que ya usa la versión publicada
    expect(localStorage.getItem(CHART_STORAGE_KEY)).toBe('bars');

    fireEvent.mouseLeave(cell('Gator'));
    hover('De un amigo');
    expect(card().getByRole('button', { name: 'Barras' }).getAttribute('aria-pressed')).toBe('true');
  });

  test('si el almacenamiento falla, se usan las estrellas y elegir sigue funcionando', async () => {
    const original = Object.getOwnPropertyDescriptor(window, 'localStorage')!;
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      get() {
        throw new Error('sin almacenamiento');
      },
    });
    try {
      vi.resetModules(); // la elección se recuerda en el módulo: uno nuevo, sin lo elegido en otros tests
      const { PartyList: FreshList } = await import('./PartyList');
      render(<FreshList mons={[gator]} channel={quiet} />);
      hover('Gator');
      expect(card().getByRole('button', { name: 'Estrella' }).getAttribute('aria-pressed')).toBe('true');
      fireEvent.click(card().getByRole('button', { name: 'Barras' }));
      expect(card().getByRole('button', { name: 'Barras' }).getAttribute('aria-pressed')).toBe('true');
    } finally {
      Object.defineProperty(window, 'localStorage', original);
    }
  });

  test('useChartKind comparte la elección con las listas', () => {
    function Probe() {
      const [chart, setChart] = useChartKind();
      return <button onClick={() => setChart('bars')}>{'elegida:' + chart}</button>;
    }
    render(
      <>
        <Probe />
        <PartyList mons={[gator]} channel={quiet} />
      </>,
    );
    // La elección de otros tests persiste en el módulo: se parte de estrella para que el cambio a barras se note.
    hover('Gator');
    fireEvent.click(card().getByRole('button', { name: 'Estrella' }));
    expect(card().getByRole('button', { name: 'Barras' }).getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(screen.getByRole('button', { name: /^elegida:/ }));
    hover('Gator');
    expect(card().getByRole('button', { name: 'Barras' }).getAttribute('aria-pressed')).toBe('true');
  });
});

describe('qué se enseña de cada uno', () => {
  const first = partyMon({ ...gator, item: 249, moves: [{ id: 33, pp: 35 }] });
  const second = partyMon({ ...gator, pid: 5, species: 25, nickname: 'Pika', item: 249, moves: [{ id: 33, pp: 35 }] });
  const mons = [first, second];

  test('sin nivel, objeto ni PS en `hidden`, la fila no los lleva (las celdas quedan vacías)', () => {
    const { container } = render(<PartyList mons={mons} channel={quiet} hidden={['level', 'item', 'hp']} />);
    expect(container.querySelector('.mon-level')?.textContent).toBe('');
    expect(container.querySelector('.mon-item')?.textContent).toBe('');
    expect(container.querySelector('meter')).toBeNull();
    expect(container.querySelector('.mon-hp')).toBeNull();
    expect(container.textContent).not.toContain('Nv.');
    expect(container.textContent).not.toContain('Carbón');
  });

  test('la tarjeta recibe lo oculto', () => {
    render(<PartyList mons={mons} channel={quiet} hidden={['moves']} />);
    fireEvent.mouseEnter(screen.getAllByRole('listitem')[0]);
    expect(screen.getByRole('tooltip')).toBeTruthy();
    expect(screen.queryByRole('list', { name: 'Movimientos' })).toBeNull();
  });

  test('los que están en el campo van marcados', () => {
    render(<PartyList mons={mons} channel={quiet} active={[1]} />);
    const rows = screen.getAllByRole('listitem');
    expect(rows[1].className).toContain('active');
    expect(rows[1].getAttribute('aria-current')).toBe('true');
    expect(rows[0].className).not.toContain('active');
  });

  test('uno sin desvelar es «?», sin nombre, nivel, objeto, PS, título ni tarjeta, y no se pide su icono', () => {
    const { ch, asked } = channel();
    const { container } = render(<PartyList mons={mons} channel={ch} unseen={[0]} />);
    const row = screen.getAllByRole('listitem')[0];
    expect(within(row).getByText('???')).toBeTruthy();
    expect(row.querySelector('.mon-unknown')?.textContent).toBe('?');
    expect(row.querySelector('.mon-item')?.textContent).toBe('');
    expect(row.getAttribute('title')).toBeNull();
    // Nivel y PS dirían algo de quien aún no ha salido. La celda del nivel queda vacía para que la rejilla no se mueva.
    expect(row.querySelector('.mon-level')?.textContent).toBe('');
    expect(row.querySelector('meter')).toBeNull();
    expect(row.querySelector('.mon-hp')).toBeNull();
    expect(screen.getAllByRole('listitem')[1].textContent).toContain(`Nv. ${second.level}`);
    fireEvent.mouseEnter(row);
    expect(screen.queryByRole('tooltip')).toBeNull();
    expect(asked).toEqual([{ t: 'sprites', looks: [lookOf(second)] }]); // el icono del tapado no se pide
    expect(container.textContent).not.toContain(first.nickname);
  });
});

describe('los puntos de esfuerzo en la tarjeta', () => {
  test('con `evYield`, la tarjeta los lleva; sin él, no', () => {
    const { rerender } = render(<PartyList mons={[gator]} channel={quiet} evYield />);
    hover('Gator');
    expect(card().getByText('PE al derrotarlo: 2 Ataque · 1 Defensa')).toBeTruthy();
    rerender(<PartyList mons={[gator]} channel={quiet} />);
    expect(card().queryByText(/^PE al derrotarlo/)).toBeNull();
  });
});
