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
    locale: 'es',
    game: { label: 'SoulSilver', path: 'F:/juego.nds', savedAt: Date.now() - 5 * 60_000, keepsSound: true, clockSetInGame: false },
    home: null,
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
const options = () => screen.getByRole('button', { name: /^Opciones/ });
const openOptions = () => fireEvent.click(options());
const names = () => screen.getAllByRole('button').map((b) => b.getAttribute('aria-label') ?? b.textContent);
const SCREEN_CONTROLS = ['Tamaño del juego', 'Pantalla de arriba', 'Disposición'];

describe('Toolbar: los iconos', () => {
  test('con un juego, cinco: los juegos, estados, sonido, pantalla completa y opciones', () => {
    const { onPick, onFullscreen } = show();
    expect(names()).toEqual(['Volver a los juegos', 'Estado 1', 'Silenciar', 'Pantalla completa', 'Opciones']);
    fireEvent.click(screen.getByRole('button', { name: 'Volver a los juegos' }));
    expect(onPick).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Pantalla completa' }));
    expect(onFullscreen).toHaveBeenCalledTimes(1);
  });

  test('sin juego, solo las opciones', () => {
    show({ game: null, states: null });
    expect(names()).toEqual(['Opciones']);
  });

  test('en la portada, con lo de la sala delante, y sin la columna, que no hay', () => {
    show({ game: null, states: null, home: <button type="button">Crear sala</button> }, { column: false });
    expect(names()).toEqual(['Crear sala', 'Opciones']);
    cleanup();
    show({ game: null, states: null, home: <i /> });
    openOptions();
    expect(screen.queryByText('Ocultar la columna')).toBeNull();
  });

  test('en Opciones, el juego (y su ruta al pasar el ratón) y cuándo se guardó', () => {
    show();
    openOptions();
    expect(screen.getByText('SoulSilver').title).toBe('F:/juego.nds');
    expect(screen.getByText('Guardado hace 5 min')).toBeTruthy();
  });

  test('si nunca se ha guardado, lo dice', () => {
    show({ game: { label: 'SoulSilver', path: 'x', savedAt: null, keepsSound: true, clockSetInGame: false } });
    openOptions();
    expect(screen.getByText('Sin guardar')).toBeTruthy();
  });
});

describe('Toolbar: lo que no está como siempre se ve sin abrir Opciones', () => {
  test('de fábrica, nada', () => {
    show();
    expect(options().textContent).toBe('');
  });

  test('la velocidad y la hora fija', () => {
    show({}, { speed: 2.5, timeOfDay: 'night' });
    expect(options().textContent).toBe('2,5×Noche');
    expect(options().getAttribute('aria-label')).toBe('Opciones · 2,5× · Noche');
  });

  test('si el PC no llega, a cuánto va', () => {
    show({ realSpeed: 4.12 }, { speed: 5 });
    expect(options().textContent).toBe('va a 4,1×');
  });
});

describe('Toolbar: velocidad', () => {
  test('ofrece de 0,5× a 5× y avisa de la elegida', () => {
    const { onChange } = show();
    openOptions();
    const speeds = Array.from((screen.getByLabelText('Velocidad') as HTMLSelectElement).options).map((o) => o.text);
    expect(speeds).toEqual(['0,5×', '1×', '1,5×', '2×', '2,5×', '3×', '3,5×', '4×', '4,5×', '5×']);
    expect(value('Velocidad')).toBe('1');
    fireEvent.change(screen.getByLabelText('Velocidad'), { target: { value: '2.5' } });
    expect(onChange).toHaveBeenCalledWith({ speed: 2.5 });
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

describe('Toolbar: hora del juego', () => {
  test('de fábrica sigue al reloj del PC, y ofrece las cuatro franjas', () => {
    const { onChange } = show();
    openOptions();
    const select = screen.getByLabelText('Hora del juego') as HTMLSelectElement;
    expect(Array.from(select.options, (o) => o.text)).toEqual(['La de tu reloj', 'Mañana', 'Día', 'Tarde', 'Noche']);
    expect(select.selectedOptions[0].text).toBe('La de tu reloj');
    fireEvent.change(select, { target: { value: 'evening' } });
    expect(onChange).toHaveBeenLastCalledWith({ timeOfDay: 'evening' });
  });

  test('se puede volver al reloj, también sin juego', () => {
    const { onChange } = show({ game: null, states: null }, { timeOfDay: 'night' });
    openOptions();
    expect(value('Hora del juego')).toBe('night');
    fireEvent.change(screen.getByLabelText('Hora del juego'), { target: { value: '' } });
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

  test('Opciones tiene el volumen y la casilla del sonido a 1×', () => {
    const { onChange } = show({}, { volume: 70 });
    expect(screen.queryByLabelText('Volumen')).toBeNull();
    openOptions();
    expect(value('Volumen')).toBe('70');
    fireEvent.change(screen.getByLabelText('Volumen'), { target: { value: '30' } });
    expect(onChange).toHaveBeenLastCalledWith({ volume: 30, muted: false });
    const normal = screen.getByLabelText('Música y efectos a 1×') as HTMLInputElement;
    expect(normal.checked).toBe(true);
    fireEvent.click(normal);
    expect(onChange).toHaveBeenLastCalledWith({ normalSound: false });
  });

  test('si el juego no lo permite, la casilla sale quitada y desactivada, con el motivo', () => {
    show({ game: { label: 'Otro', path: 'x', savedAt: null, keepsSound: false, clockSetInGame: false } });
    openOptions();
    const normal = screen.getByLabelText('Música y efectos a 1×') as HTMLInputElement;
    expect(normal.disabled).toBe(true);
    expect(normal.checked).toBe(false);
    expect(screen.getByText(/Este juego no lo permite/)).toBeTruthy();
  });
});

describe('Toolbar: estados de guardado', () => {
  const today = (h: number, m: number) => new Date(new Date().setHours(h, m, 0, 0)).getTime();
  const openStates = () => fireEvent.click(screen.getByRole('button', { name: /^Estado \d$/ }));
  const slot = (n: number) => screen.getByRole('button', { name: new RegExp(`^Hueco ${n}`) });

  test('dice el hueco elegido, y el desplegable enseña los 4 con su hora, su fecha o vacío', () => {
    show({ states: { slots: [today(9, 5), null, new Date(2026, 0, 3).getTime(), null], canUndo: false } }, { stateSlot: 2 });
    expect(screen.getByRole('button', { name: 'Estado 2' })).toBeTruthy();
    openStates();
    expect(slot(1).textContent).toContain('09:05');
    expect(slot(2).textContent).toContain('vacío');
    expect(slot(3).textContent).toContain('3/1');
    expect(slot(2).getAttribute('aria-pressed')).toBe('true');
    expect(slot(1).getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByText(/^F1–F4 cargan/)).toBeTruthy();
  });

  test('en un Mac dice que las F van con fn: solas son el brillo y demás', () => {
    const platform = vi.spyOn(navigator, 'platform', 'get').mockReturnValue('MacIntel');
    show();
    openStates();
    expect(screen.getByText(/^fn\+F1–F4 cargan/)).toBeTruthy();
    platform.mockRestore();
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
  test('tamaño, reparto, disposición e intercambio van en Opciones, que empieza cerrado', () => {
    show();
    for (const label of SCREEN_CONTROLS) expect(screen.queryByLabelText(label)).toBeNull();
    openOptions();
    for (const label of SCREEN_CONTROLS) expect(screen.getByLabelText(label)).toBeTruthy();
    expect(screen.getByText('Intercambiar pantallas')).toBeTruthy();
  });

  test('tamaño, reparto, disposición e intercambio', () => {
    const { onChange } = show({}, { size: 90, split: 65 });
    openOptions();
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

  test('con una consola de una pantalla, solo sale el tamaño', () => {
    show({ twoScreens: false });
    openOptions();
    expect(screen.getByLabelText('Tamaño del juego')).toBeTruthy();
    for (const label of SCREEN_CONTROLS.slice(1)) expect(screen.queryByLabelText(label)).toBeNull();
    expect(screen.queryByText('Intercambiar pantallas')).toBeNull();
  });

  test('se cierra con Esc, al volver a pulsar o al pulsar fuera, pero no al usarlo', () => {
    const { onChange } = show();
    openOptions();
    fireEvent.click(screen.getByRole('button', { name: 'Intercambiar pantallas' }));
    expect(onChange).toHaveBeenCalled();
    expect(screen.getByLabelText('Tamaño del juego')).toBeTruthy();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByLabelText('Tamaño del juego')).toBeNull();
    openOptions();
    openOptions();
    expect(screen.queryByLabelText('Tamaño del juego')).toBeNull();
    openOptions();
    fireEvent.pointerDown(document.body);
    expect(screen.queryByLabelText('Tamaño del juego')).toBeNull();
  });
});

describe('Toolbar: la columna', () => {
  test('se oculta desde Opciones', () => {
    const { onChange } = show();
    openOptions();
    fireEvent.click(screen.getByRole('button', { name: 'Ocultar la columna' }));
    expect(onChange).toHaveBeenLastCalledWith({ column: false });
    expect(screen.queryByLabelText('Volumen')).toBeNull(); // todo se mueve: el panel no se queda suelto
  });

  test('oculta, el primer icono la vuelve a mostrar, también sin juego', () => {
    for (const game of [undefined, null]) {
      const { onChange } = show(game === null ? { game, states: null } : {}, { column: false });
      const [first] = screen.getAllByRole('button');
      expect(first.getAttribute('aria-label')).toBe('Mostrar la columna');
      fireEvent.click(first);
      expect(onChange).toHaveBeenLastCalledWith({ column: true });
      cleanup();
    }
  });
});

test.each([
  ['Ocultar la columna', true],
  ['Mostrar la columna', false],
])('Toolbar: tras «%s» con el teclado, el foco queda en Opciones', (name, column) => {
  show({}, { column });
  if (column) openOptions();
  const button = screen.getByRole('button', { name });
  button.focus();
  fireEvent.click(button);
  expect(document.activeElement).toBe(options());
});

describe('Toolbar: el teclado vuelve al juego', () => {
  test('al elegir en un desplegable con el ratón', () => {
    const { focusGame } = show();
    openOptions();
    fireEvent.pointerDown(screen.getByLabelText('Velocidad'));
    expect(focusGame).not.toHaveBeenCalled(); // aún está eligiendo
    fireEvent.change(screen.getByLabelText('Velocidad'), { target: { value: '2' } });
    expect(focusGame).toHaveBeenCalledTimes(1);
  });

  test('al soltar un deslizador', () => {
    const { focusGame } = show();
    openOptions();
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
    ['el texto de un desplegable', 'Velocidad', (c: Element) => c.parentElement!.querySelector('span')!],
    ['el texto de un deslizador', 'Tamaño del juego', (c: Element) => c.parentElement!.querySelector('span')!],
    ['el texto de la casilla', 'Música y efectos a 1×', (c: Element) => c.parentElement!],
    ['el texto del volumen', 'Volumen', (c: Element) => c.parentElement!],
  ])('al pulsar %s', (_what, label, around) => {
    const { focusGame } = show();
    openOptions();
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
    ['el texto de un desplegable', 'Velocidad', (c: Element) => c.parentElement!.querySelector('span')!],
    ['la casilla', 'Música y efectos a 1×', (c: Element) => c],
  ])('al usar %s con una tecla del juego mantenida', (_what, label, part) => {
    const { focusGame } = show();
    openOptions();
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
    openOptions();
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
    openOptions();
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
    openOptions();
    const speed = screen.getByLabelText('Velocidad');
    expect(fireEvent.keyDown(speed, { code: 'ArrowDown' })).toBe(true);
    fireEvent.change(speed, { target: { value: '2' } });
    expect(focusGame).not.toHaveBeenCalled();
  });

  test('si se deja un desplegable como estaba, la primera tecla lo suelta y no lo cambia', () => {
    const { focusGame } = show();
    openOptions();
    const speed = screen.getByLabelText('Velocidad');
    fireEvent.pointerDown(speed);
    expect(fireEvent.keyDown(speed, { code: 'ArrowDown' })).toBe(false); // cancelada
    expect(focusGame).toHaveBeenCalledTimes(1);
  });

  test('quien va con el tabulador conserva el foco', () => {
    const { focusGame } = show();
    openOptions();
    const speed = screen.getByLabelText('Velocidad');
    expect(fireEvent.keyDown(speed, { code: 'ArrowDown' })).toBe(true);
    fireEvent.change(speed, { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Silenciar' }));
    expect(focusGame).not.toHaveBeenCalled();
  });
});

test('Toolbar: Ajustes, en Opciones, abre la ventana, también sin juego', () => {
  const { onSettings } = show({ game: null, states: null });
  openOptions();
  fireEvent.click(screen.getByRole('button', { name: 'Ajustes' }));
  expect(onSettings).toHaveBeenCalledTimes(1);
});
