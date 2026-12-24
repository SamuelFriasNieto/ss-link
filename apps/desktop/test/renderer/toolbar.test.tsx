// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { DEFAULTS, type Settings } from '../../src/renderer/settings';
import { Toolbar, type ToolbarProps } from '../../src/renderer/Toolbar';

afterEach(cleanup);

function show(props: Partial<ToolbarProps> = {}, settings: Partial<Settings> = {}) {
  const onChange = vi.fn();
  const focusGame = vi.fn();
  const all: ToolbarProps = {
    game: { label: 'SoulSilver', path: 'F:/juego.nds', savedAt: Date.now() - 5 * 60_000, keepsSound: true },
    status: '',
    onPick: vi.fn(),
    settings: { ...DEFAULTS, ...settings },
    onChange,
    realSpeed: null,
    twoScreens: true,
    onFullscreen: vi.fn(),
    focusGame,
    states: { slots: [null, null, null, null], canUndo: false },
    onState: vi.fn(),
    onSettings: vi.fn(),
    ...props,
  };
  render(<Toolbar {...all} />);
  return { ...all, onChange, focusGame };
}
const value = (label: string) => (screen.getByLabelText(label) as HTMLInputElement | HTMLSelectElement).value;
const openSound = () => fireEvent.click(screen.getByRole('button', { name: 'Sonido' }));
const openScreens = () => fireEvent.click(screen.getByRole('button', { name: 'Pantallas' }));
const SCREEN_CONTROLS = ['Tamaño del juego', 'Pantalla de arriba', 'Disposición', 'Intercambiar pantallas'];

describe('Toolbar: el juego', () => {
  test('sin juego ofrece cargar una ROM desde el selector', () => {
    const { onPick } = show({ game: null });
    fireEvent.click(screen.getByText('Cargar ROM'));
    expect(onPick).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/Guardado/)).toBeNull();
  });

  test('con juego, su nombre (y la ruta al pasar el ratón) y cuándo se guardó; pulsarlo elige otra ROM', () => {
    const { onPick } = show();
    const game = screen.getByText('SoulSilver').closest('button')!;
    expect(game.title).toContain('F:/juego.nds');
    expect(screen.getByText('Guardado hace 5 min')).toBeTruthy();
    expect(screen.queryByText('Última ROM')).toBeNull();
    fireEvent.click(game);
    expect(onPick).toHaveBeenCalledTimes(1);
  });

  test('si nunca se ha guardado, lo dice', () => {
    show({ game: { label: 'SoulSilver', path: 'x', savedAt: null, keepsSound: true } });
    expect(screen.getByText('Sin guardar')).toBeTruthy();
  });

  test('mientras carga, dice qué pasa', () => {
    show({ game: null, status: 'Cargando…' });
    expect(screen.getByText('Cargando…')).toBeTruthy();
  });
});

describe('Toolbar: velocidad', () => {
  test('ofrece de 0,5× a 5× y avisa de la elegida', () => {
    const { onChange } = show();
    const options = Array.from((screen.getByLabelText('Velocidad') as HTMLSelectElement).options).map((o) => o.text);
    expect(options).toEqual(['0,5×', '1×', '1,5×', '2×', '2,5×', '3×', '3,5×', '4×', '4,5×', '5×']);
    expect(value('Velocidad')).toBe('1');
    fireEvent.change(screen.getByLabelText('Velocidad'), { target: { value: '2.5' } });
    expect(onChange).toHaveBeenCalledWith({ speed: 2.5 });
  });

  test('si el PC no llega, dice a cuánto va', () => {
    show({ realSpeed: 4.12 }, { speed: 5 });
    expect(screen.getByText('va a 4,1×')).toBeTruthy();
  });

  test.each([
    [null, 5],
    [4.9, 5],
    [1, 1],
    [0.8, 1], // a 1× no hay nada que el jugador pueda hacer bajando la velocidad
  ])('si llega (%s de %s), no dice nada', (realSpeed, speed) => {
    show({ realSpeed }, { speed });
    expect(screen.queryByText(/va a/)).toBeNull();
  });
});

describe('Toolbar: lo de las funcionalidades', () => {
  test('al elegir con el ratón, el teclado vuelve al juego', () => {
    const { focusGame } = show({ extras: <select aria-label="De una funcionalidad"><option>a</option><option>b</option></select> });
    const select = screen.getByLabelText('De una funcionalidad');
    fireEvent.pointerDown(select);
    fireEvent.change(select, { target: { value: 'b' } });
    expect(focusGame).toHaveBeenCalled();
  });
});

describe('Toolbar: hora del juego', () => {
  const FOLLOWS = 'Hora del juego: sigue a tu reloj';
  const pressed = () => screen.getAllByRole('button', { pressed: true }).map((b) => b.textContent);

  test('de fábrica sigue al reloj del PC, y el panel ofrece las cuatro franjas', () => {
    show();
    const button = screen.getByRole('button', { name: FOLLOWS });
    expect(button.textContent).toBe('Hora');
    expect(screen.queryByText('Mañana')).toBeNull();
    fireEvent.click(button);
    for (const name of ['Seguir mi reloj', 'Mañana', 'Día', 'Tarde', 'Noche']) expect(screen.getByRole('button', { name })).toBeTruthy();
    expect(pressed()).toEqual(['Seguir mi reloj']);
  });

  test.each([['Mañana', 'morning'], ['Día', 'day'], ['Tarde', 'evening'], ['Noche', 'night']])('«%s» se elige sin cerrar el panel', (name, timeOfDay) => {
    const { onChange } = show();
    fireEvent.click(screen.getByRole('button', { name: FOLLOWS }));
    fireEvent.click(screen.getByRole('button', { name }));
    expect(onChange).toHaveBeenCalledWith({ timeOfDay });
    expect(screen.getByRole('button', { name })).toBeTruthy();
  });

  test('con la hora cambiada se ve sin abrir el panel, y se puede volver al reloj, también sin juego', () => {
    const { onChange } = show({ game: null, states: null }, { timeOfDay: 'night' });
    const button = screen.getByRole('button', { name: 'Hora del juego: Noche' });
    expect(button.textContent).toBe('Noche');
    fireEvent.click(button);
    expect(pressed()).toEqual(['Noche']);
    fireEvent.click(screen.getByRole('button', { name: 'Seguir mi reloj' }));
    expect(onChange).toHaveBeenCalledWith({ timeOfDay: null });
  });
});

describe('Toolbar: sonido', () => {
  test('el altavoz silencia y vuelve', () => {
    const { onChange } = show();
    fireEvent.click(screen.getByRole('button', { name: 'Silenciar' }));
    expect(onChange).toHaveBeenLastCalledWith({ muted: true });
    cleanup();
    const again = show({}, { muted: true });
    const button = screen.getByRole('button', { name: 'Silenciar' });
    expect(button.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(button);
    expect(again.onChange).toHaveBeenLastCalledWith({ muted: false });
  });

  test('el desplegable tiene el volumen y la casilla del sonido a 1×', () => {
    const { onChange } = show({}, { volume: 70 });
    expect(screen.queryByLabelText('Volumen')).toBeNull();
    openSound();
    expect(value('Volumen')).toBe('70');
    fireEvent.change(screen.getByLabelText('Volumen'), { target: { value: '30' } });
    expect(onChange).toHaveBeenLastCalledWith({ volume: 30, muted: false });
    const normal = screen.getByLabelText('Música y efectos a 1×') as HTMLInputElement;
    expect(normal.checked).toBe(true);
    fireEvent.click(normal);
    expect(onChange).toHaveBeenLastCalledWith({ normalSound: false });
  });

  test('si el juego no lo permite, la casilla sale quitada y desactivada, con el motivo', () => {
    show({ game: { label: 'Otro', path: 'x', savedAt: null, keepsSound: false } });
    openSound();
    const normal = screen.getByLabelText('Música y efectos a 1×') as HTMLInputElement;
    expect(normal.disabled).toBe(true);
    expect(normal.checked).toBe(false);
    expect(screen.getByText(/Este juego no lo permite/)).toBeTruthy();
  });

  test('se cierra con Esc, al volver a pulsar o al pulsar fuera, pero no al usarlo', () => {
    show();
    openSound();
    fireEvent.pointerDown(screen.getByLabelText('Volumen'));
    expect(screen.queryByLabelText('Volumen')).not.toBeNull();
    fireEvent.pointerDown(document.body);
    expect(screen.queryByLabelText('Volumen')).toBeNull();
    openSound();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByLabelText('Volumen')).toBeNull();
    openSound();
    openSound();
    expect(screen.queryByLabelText('Volumen')).toBeNull();
  });
});

describe('Toolbar: estados de guardado', () => {
  const today = (h: number, m: number) => new Date(new Date().setHours(h, m, 0, 0)).getTime();
  const openStates = () => fireEvent.click(screen.getByRole('button', { name: /^Estado \d$/ }));
  const slot = (n: number) => screen.getByRole('button', { name: new RegExp(`^Hueco ${n}`) });

  test('sin juego, el control sale desactivado', () => {
    show({ game: null, states: null });
    expect((screen.getByRole('button', { name: /^Estado \d$/ }) as HTMLButtonElement).disabled).toBe(true);
  });

  test('dice el hueco elegido, y el desplegable enseña los 4 con su hora, su fecha o vacío', () => {
    show({ states: { slots: [today(9, 5), null, new Date(2026, 0, 3).getTime(), null], canUndo: false } }, { stateSlot: 2 });
    expect(screen.getByRole('button', { name: 'Estado 2' })).toBeTruthy();
    openStates();
    expect(slot(1).textContent).toContain('09:05');
    expect(slot(2).textContent).toContain('vacío');
    expect(slot(3).textContent).toContain('3/1');
    expect(slot(2).getAttribute('aria-pressed')).toBe('true');
    expect(slot(1).getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByText(/F1–F4 cargan/)).toBeTruthy();
  });

  test('elegir un hueco solo lo elige', () => {
    const { onChange, onState } = show();
    openStates();
    fireEvent.click(slot(3));
    expect(onChange).toHaveBeenLastCalledWith({ stateSlot: 3 });
    expect(onState).not.toHaveBeenCalled();
  });

  test('guardar y cargar van al hueco elegido; cargar no se puede con el hueco vacío', () => {
    const empty = show();
    openStates();
    expect((screen.getByRole('button', { name: 'Cargar estado' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Guardar estado' }));
    expect(empty.onState).toHaveBeenCalledWith('save');
    cleanup();
    const full = show({ states: { slots: [Date.now(), null, null, null], canUndo: false } });
    openStates();
    fireEvent.click(screen.getByRole('button', { name: 'Cargar estado' }));
    expect(full.onState).toHaveBeenCalledWith('load');
  });

  test('deshacer la carga solo se puede justo después de una carga', () => {
    show();
    openStates();
    expect((screen.getByRole('button', { name: /Deshacer carga/ }) as HTMLButtonElement).disabled).toBe(true);
    cleanup();
    const { onState } = show({ states: { slots: [null, null, null, null], canUndo: true } });
    openStates();
    fireEvent.click(screen.getByRole('button', { name: /Deshacer carga/ }));
    expect(onState).toHaveBeenCalledWith('undo');
  });

  test('tras guardar, cargar o deshacer, el desplegable se cierra y el teclado vuelve al juego', () => {
    const { focusGame } = show();
    openStates();
    const save = screen.getByRole('button', { name: 'Guardar estado' });
    fireEvent.pointerDown(save);
    fireEvent.pointerUp(save);
    fireEvent.click(save);
    expect(screen.queryByRole('button', { name: 'Guardar estado' })).toBeNull();
    expect(focusGame).toHaveBeenCalled();
  });

  test('quien lo usa con el teclado no pierde el sitio: el foco queda en el control', () => {
    const { focusGame } = show();
    openStates();
    const save = screen.getByRole('button', { name: 'Guardar estado' });
    save.focus();
    fireEvent.keyDown(save, { key: 'Enter', code: 'Enter' });
    fireEvent.click(save);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: /^Estado \d$/ }));
    expect(focusGame).not.toHaveBeenCalled();
  });

  test('al cerrarlo con Esc desde dentro, el foco queda en el control', () => {
    show();
    openStates();
    slot(2).focus();
    fireEvent.keyDown(slot(2), { key: 'Escape' });
    expect(document.activeElement).toBe(screen.getByRole('button', { name: /^Estado \d$/ }));
  });

  test('con el teclado en el juego, cerrarlo con Esc no se lo quita', () => {
    show();
    openStates();
    (document.activeElement as HTMLElement | null)?.blur(); // tras usar el ratón, el foco está fuera de la barra
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(document.activeElement).toBe(document.body);
  });

  test('se cierra con Esc o al pulsar fuera', () => {
    show();
    openStates();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('button', { name: 'Guardar estado' })).toBeNull();
    openStates();
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('button', { name: 'Guardar estado' })).toBeNull();
  });
});

describe('Toolbar: pantallas', () => {
  test('tamaño, reparto, disposición e intercambio van en el panel Pantallas, que empieza cerrado', () => {
    show();
    for (const label of SCREEN_CONTROLS) expect(screen.queryByLabelText(label)).toBeNull();
    openScreens();
    for (const label of SCREEN_CONTROLS) expect(screen.getByLabelText(label)).toBeTruthy();
  });

  test('tamaño, reparto, disposición e intercambio', () => {
    const { onChange } = show({}, { size: 90, split: 65 });
    openScreens();
    expect(value('Tamaño del juego')).toBe('90');
    fireEvent.change(screen.getByLabelText('Tamaño del juego'), { target: { value: '60' } });
    expect(onChange).toHaveBeenLastCalledWith({ size: 60 });

    expect(value('Pantalla de arriba')).toBe('65');
    fireEvent.change(screen.getByLabelText('Pantalla de arriba'), { target: { value: '40' } });
    expect(onChange).toHaveBeenLastCalledWith({ split: 40 });

    expect(value('Disposición')).toBe('stacked-top');
    fireEvent.change(screen.getByLabelText('Disposición'), { target: { value: 'side-touch' } });
    expect(onChange).toHaveBeenLastCalledWith({ direction: 'side', split: 35, swapped: false });

    fireEvent.click(screen.getByRole('button', { name: 'Intercambiar pantallas' }));
    expect(onChange).toHaveBeenLastCalledWith({ direction: 'stacked', split: 35, swapped: true });
  });

  test('la pantalla completa sigue en la barra, sin abrir nada', () => {
    const { onFullscreen } = show();
    fireEvent.click(screen.getByRole('button', { name: 'Pantalla completa' }));
    expect(onFullscreen).toHaveBeenCalledTimes(1);
  });

  test('con una consola de una pantalla, el panel solo tiene el tamaño', () => {
    show({ twoScreens: false });
    openScreens();
    expect(screen.getByLabelText('Tamaño del juego')).toBeTruthy();
    for (const label of SCREEN_CONTROLS.slice(1)) expect(screen.queryByLabelText(label)).toBeNull();
  });

  test('se cierra con Esc, al volver a pulsar o al pulsar fuera, pero no al usarlo', () => {
    const { onChange } = show();
    openScreens();
    fireEvent.click(screen.getByRole('button', { name: 'Intercambiar pantallas' }));
    expect(onChange).toHaveBeenCalled();
    expect(screen.getByLabelText('Tamaño del juego')).toBeTruthy();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByLabelText('Tamaño del juego')).toBeNull();
    openScreens();
    openScreens();
    expect(screen.queryByLabelText('Tamaño del juego')).toBeNull();
    openScreens();
    fireEvent.pointerDown(document.body);
    expect(screen.queryByLabelText('Tamaño del juego')).toBeNull();
  });
});

describe('Toolbar: lo que se quita en Ajustes → Disposición', () => {
  const ALL = ['states', 'speed', 'sound', 'time', 'fullscreen', 'screens', 'column'];

  test('quitado todo, quedan el juego y Ajustes', () => {
    show({}, { hiddenTools: ALL });
    expect(screen.getAllByRole('button').map((b) => b.getAttribute('aria-label') ?? b.textContent)).toEqual(['Cambiar de juego · SoulSilver', 'Ajustes']);
    expect(screen.queryByLabelText('Velocidad')).toBeNull();
  });

  test('con una hora fija, su control sale igual: nadie debe quedarse de noche sin darse cuenta', () => {
    show({}, { hiddenTools: ALL, timeOfDay: 'night' });
    expect(screen.getByRole('button', { name: 'Hora del juego: Noche' })).toBeTruthy();
  });
});

describe('Toolbar: la columna', () => {
  test('el último botón de la barra oculta la columna', () => {
    const { onChange } = show();
    const last = screen.getAllByRole('button').at(-1)!;
    expect(last.getAttribute('aria-label')).toBe('Ocultar la columna');
    expect(last.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(last);
    expect(onChange).toHaveBeenLastCalledWith({ column: false });
  });

  test('oculta, el mismo botón la vuelve a mostrar, también sin juego', () => {
    const { onChange } = show({ game: null }, { column: false });
    const button = screen.getByRole('button', { name: 'Mostrar la columna' });
    expect(button.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(button);
    expect(onChange).toHaveBeenLastCalledWith({ column: true });
  });
});

describe('Toolbar: el teclado vuelve al juego', () => {
  test('al elegir en un desplegable con el ratón', () => {
    const { focusGame } = show();
    fireEvent.pointerDown(screen.getByLabelText('Velocidad'));
    expect(focusGame).not.toHaveBeenCalled(); // aún está eligiendo
    fireEvent.change(screen.getByLabelText('Velocidad'), { target: { value: '2' } });
    expect(focusGame).toHaveBeenCalledTimes(1);
  });

  test('al soltar un deslizador', () => {
    const { focusGame } = show();
    openScreens();
    const size = screen.getByLabelText('Tamaño del juego');
    fireEvent.pointerDown(size);
    fireEvent.change(size, { target: { value: '70' } });
    expect(focusGame).not.toHaveBeenCalled(); // si perdiera el foco a medias, se cortaría el arrastre
    fireEvent.pointerUp(size);
    expect(focusGame).toHaveBeenCalledTimes(1);
  });

  test('al pulsar un botón', () => {
    const { focusGame } = show();
    const button = screen.getByRole('button', { name: 'Silenciar' });
    fireEvent.pointerDown(button);
    fireEvent.pointerUp(button);
    fireEvent.click(button);
    expect(focusGame).toHaveBeenCalled();
  });

  // Al pulsar el icono o el texto, el navegador pone el foco en su control y le manda otro clic, después de soltar.
  test.each([
    ['el icono de un desplegable', 'Velocidad', (c: Element) => c.parentElement!.querySelector('svg')!],
    ['el icono de un deslizador', 'Tamaño del juego', (c: Element) => c.parentElement!.querySelector('svg')!],
    ['el texto de la casilla', 'Música y efectos a 1×', (c: Element) => c.parentElement!],
    ['el texto del volumen', 'Volumen', (c: Element) => c.parentElement!],
  ])('al pulsar %s', (_what, label, around) => {
    const { focusGame } = show();
    openSound();
    openScreens();
    const control = screen.getByLabelText(label);
    const order: string[] = [];
    control.addEventListener('click', () => order.push('foco en el control'));
    focusGame.mockImplementation(() => order.push('foco en el juego'));
    const target = around(control);
    fireEvent.pointerDown(target);
    fireEvent.pointerUp(target);
    fireEvent.click(target);
    expect(order).toContain('foco en el control');
    expect(order.at(-1)).toBe('foco en el juego');
  });

  // Correr con Z mientras se toca la barra: el sistema repite la tecla unas 30 veces por segundo.
  test.each([
    ['un deslizador', 'Tamaño del juego', (c: Element) => c],
    ['el icono de un desplegable', 'Velocidad', (c: Element) => c.parentElement!.querySelector('svg')!],
    ['la casilla', 'Música y efectos a 1×', (c: Element) => c],
  ])('al usar %s con una tecla del juego mantenida', (_what, label, part) => {
    const { focusGame } = show();
    openSound();
    openScreens();
    const control = screen.getByLabelText(label);
    const order: string[] = [];
    control.addEventListener('click', () => order.push('foco en el control'));
    focusGame.mockImplementation(() => order.push('foco en el juego'));
    const held = (on: Element) => fireEvent.keyDown(on, { code: 'KeyZ', repeat: true });
    fireEvent.pointerDown(part(control));
    held(control);
    fireEvent.pointerUp(part(control));
    held(document.body);
    fireEvent.click(part(control));
    expect(order.at(-1)).toBe('foco en el juego');
  });

  test('con una flecha mantenida, el deslizador que se está arrastrando no se mueve por su cuenta', () => {
    show();
    openScreens();
    const size = screen.getByLabelText('Tamaño del juego');
    fireEvent.pointerDown(size);
    expect(fireEvent.keyDown(size, { code: 'ArrowRight', repeat: true })).toBe(false); // cancelada
  });

  test('al pulsar un botón y soltar fuera de la barra', () => {
    const { focusGame } = show();
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Silenciar' }));
    fireEvent.pointerUp(document.body);
    expect(focusGame).toHaveBeenCalledTimes(1);
  });

  test('si el navegador corta el gesto (arrastrar con el dedo), quien llega con el tabulador puede usar la barra', () => {
    show();
    openScreens();
    const size = screen.getByLabelText('Tamaño del juego');
    fireEvent.pointerDown(size);
    fireEvent.pointerCancel(size);
    fireEvent.keyDown(document.body, { code: 'Tab' });
    expect(fireEvent.keyDown(size, { code: 'ArrowRight' })).toBe(true);
  });

  test('soltar el ratón sin haber tocado la barra no es cosa suya', () => {
    const { focusGame } = show();
    fireEvent.pointerDown(document.body);
    fireEvent.pointerUp(document.body);
    expect(focusGame).not.toHaveBeenCalled();
  });

  test('tras usar el ratón, quien vuelve con el tabulador conserva el foco', () => {
    const { focusGame } = show();
    const button = screen.getByRole('button', { name: 'Silenciar' });
    fireEvent.pointerDown(button);
    fireEvent.pointerUp(button);
    fireEvent.click(button);
    focusGame.mockClear();
    fireEvent.keyDown(document.body, { code: 'Tab' });
    const speed = screen.getByLabelText('Velocidad');
    expect(fireEvent.keyDown(speed, { code: 'ArrowDown' })).toBe(true);
    fireEvent.change(speed, { target: { value: '2' } });
    expect(focusGame).not.toHaveBeenCalled();
  });

  test('si se deja un desplegable como estaba, la primera tecla lo suelta y no lo cambia', () => {
    const { focusGame } = show();
    const speed = screen.getByLabelText('Velocidad');
    fireEvent.pointerDown(speed);
    expect(fireEvent.keyDown(speed, { code: 'ArrowDown' })).toBe(false); // cancelada
    expect(focusGame).toHaveBeenCalledTimes(1);
  });

  test('quien va con el tabulador conserva el foco', () => {
    const { focusGame } = show();
    const speed = screen.getByLabelText('Velocidad');
    expect(fireEvent.keyDown(speed, { code: 'ArrowDown' })).toBe(true);
    fireEvent.change(speed, { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Silenciar' }));
    expect(focusGame).not.toHaveBeenCalled();
  });
});

test('Toolbar: el botón Ajustes abre la ventana, también sin juego', () => {
  const { onSettings } = show({ game: null });
  fireEvent.click(screen.getByRole('button', { name: 'Ajustes' }));
  expect(onSettings).toHaveBeenCalledTimes(1);
});
