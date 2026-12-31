// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, onTestFinished, test, vi } from 'vitest';
import { saveLastGame } from '../../src/renderer/last-game';
import { Selector } from '../../src/renderer/Selector';
import type { LibraryApi, RomRow } from '../../src/preload/preload';

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});
const GAMES = [
  { id: 'one', name: 'Pokémon SoulSilver', system: 'nds' },
  { id: 'two', name: 'Pokémon HeartGold', system: 'nds' },
];
const y = { id: 'y', name: 'Pokémon Y', system: '3ds' };
const row = { name: 'Juego.nds', id: 'a', path: '/a/Juego.nds', game: 'one', missing: false, code: 'IPGS', verified: true, savedAt: Date.now() - 2 * 3600_000 };
function show(entries: RomRow[] = [], games = GAMES) {
  const api: LibraryApi = {
    cover: async () => null,
    catalog: async () => ({ games, entries }),
    preview: vi.fn(async () => ({ game: 'one', verified: true, name: 'Juego.nds' })),
    accept: vi.fn(async () => 'a'),
    remove: vi.fn(async () => {}),
    path: vi.fn(async () => row.path),
  };
  const play = vi.fn();
  render(<Selector locale="es" api={api} play={play} />);
  return { api, play };
}
const click = async (text: string) => fireEvent.click(await screen.findByText(text));

test('primera vez, abrir archivo y jugar', async () => {
  const { play } = show();
  await click('Abrir una ROM');
  await waitFor(() => expect(play).toHaveBeenCalledWith(row.path));
});
test('última ROM, idioma, elegir otra copia de igual nombre y quitar con confirmación', async () => {
  const { api } = show([row, { ...row, id: 'b', path: '/b/Juego.nds' }]);
  expect(await screen.findByRole('heading', { name: 'SoulSilver' })).toBeTruthy();
  await click('Cambiar de ROM');
  expect(screen.getAllByText(/Español/).length).toBeGreaterThan(1);
  await click('/a/Juego.nds');
  await click('Seguir jugando');
  await waitFor(() => expect(api.path).toHaveBeenCalledWith('a'));
  await click('Cambiar de ROM');
  await click('Quitar la ROM seleccionada');
  expect(api.remove).not.toHaveBeenCalled();
  await click('Quitar');
  expect(api.remove).toHaveBeenCalledWith('a');
});
test('una ROM de 3DS lleva todos los idiomas: la región no dice cuál', async () => {
  show([row, { ...row, id: 'b', path: '/b/Y.3ds', name: 'Y.3ds', code: 'EK2A' }]);
  await click('Cambiar de ROM');
  expect(screen.getAllByText(/Varios idiomas/).length).toBeGreaterThan(0);
});
test('una ROM movida se localiza por su id', async () => {
  const { api } = show([{ ...row, missing: true }]);
  await click('Localizar ROM');
  await waitFor(() => expect(api.accept).toHaveBeenCalledWith('a'));
});
test('se ofrece el juego correcto antes de añadir', async () => {
  const { api } = show([row]);
  await click('Añadir ROM');
  expect(await screen.findByText('Esta ROM es de Pokémon SoulSilver')).toBeTruthy();
  expect(api.accept).not.toHaveBeenCalled();
  await click('Añadir a Pokémon SoulSilver');
  expect(api.accept).toHaveBeenCalled();
});
test('versión no verificada se puede cancelar', async () => {
  const { play } = show([{ ...row, verified: false }]);
  await click('Seguir jugando');
  await click('Cancelar');
  expect(play).not.toHaveBeenCalled();
  await click('Seguir jugando');
  await click('Usar de todos modos');
  await waitFor(() => expect(play).toHaveBeenCalled());
});
test('antes de elegir una ROM de 3DS se dice qué hace falta', async () => {
  const { api } = show([row], [...GAMES, y]);
  await screen.findByRole('heading', { name: 'SoulSilver' });
  fireEvent.click(screen.getByRole('button', { name: /^Y/ }));
  expect(await screen.findByText(/\.3ds o \.cci.*descifrado.*Vulkan 1\.1/)).toBeTruthy();
  expect(api.preview).not.toHaveBeenCalled();
  await click('Elegir ROM');
  await waitFor(() => expect(api.preview).toHaveBeenCalled());
});
test('en un Mac no se piden ni gráfica ni procesador, que allí no hay que mirarlos', async () => {
  const platform = vi.spyOn(navigator, 'platform', 'get').mockReturnValue('MacIntel');
  onTestFinished(() => platform.mockRestore());
  show([row], [...GAMES, y]);
  await screen.findByRole('heading', { name: 'SoulSilver' });
  fireEvent.click(screen.getByRole('button', { name: /^Y/ }));
  expect(await screen.findByText(/\.3ds o \.cci.*descifrado/)).toBeTruthy();
  expect(screen.queryByText(/Vulkan|SSE4/)).toBeNull();
});
test('y también si la versión no está verificada; en una de DS, no', async () => {
  show([{ ...row, id: 'y', game: 'y', path: '/b/Y.3ds', name: 'Y.3ds', code: 'EK2A', verified: false }], [...GAMES, y]);
  await click('Seguir jugando');
  expect(await screen.findByText(/Y\.3ds.*Vulkan 1\.1/)).toBeTruthy();
  cleanup();
  show([{ ...row, verified: false }]);
  await click('Seguir jugando');
  await screen.findByText('Usar de todos modos');
  expect(screen.queryByText(/Vulkan/)).toBeNull();
});
test('una ROM desconocida se explica y no se carga', async () => {
  const { api, play } = show();
  vi.mocked(api.preview).mockRejectedValue(Error("Error invoking remote method 'preview-rom': Error: Juego no compatible"));
  await click('Abrir una ROM');
  expect(await screen.findByText('Juego no compatible')).toBeTruthy();
  expect(play).not.toHaveBeenCalled();
});

test('localizar otro juego también permite cancelar antes de cambiar la asociación', async () => {
  const { api } = show([{ ...row, game: 'two', missing: true }]);
  await click('Localizar ROM');
  expect(await screen.findByText('Esta ROM es de Pokémon SoulSilver')).toBeTruthy();
  await click('Cancelar');
  expect(api.accept).not.toHaveBeenCalled();
});

const heading = (name: string) => screen.findByRole('heading', { name });

test('la última partida: el sitio, cuándo se guardó y el equipo', async () => {
  saveLastGame(window.localStorage, 'a', {
    at: row.savedAt,
    place: 'Ruta 201',
    team: [{ name: 'Tortu', egg: false, hp: 20, maxHp: 40, sprite: null }],
    picture: null,
  });
  show([row]);
  expect(await screen.findByText('Ruta 201, guardado hace 2 h')).toBeTruthy();
  expect(screen.getByTitle('Tortu')).toBeTruthy();
  expect(screen.getByLabelText('PS 20 de 40')).toBeTruthy();
});
test('sin nada guardado de ella, cuándo se guardó; y si nunca se guardó, se empieza', async () => {
  show([row]);
  expect(await screen.findByText('Guardado hace 2 h')).toBeTruthy();
  cleanup();
  show([{ ...row, savedAt: null }]);
  expect(await screen.findByText('Sin guardar')).toBeTruthy();
  expect(screen.getByText('Jugar')).toBeTruthy();
});
test('las carátulas de los demás, primero los que tienes; al pulsar uno pasa a ser el de la portada', async () => {
  const { play } = show([{ ...row, id: 'b', game: 'two', savedAt: null }, row]);
  await heading('SoulSilver');
  fireEvent.click(screen.getByRole('button', { name: /HeartGold/ }));
  await heading('HeartGold');
  expect(screen.getByRole('button', { name: /SoulSilver/ }).textContent).toContain('Guardado hace 2 h');
  expect(play).not.toHaveBeenCalled(); // solo lo enseña
});
test('una ROM recién añadida pasa a la portada', async () => {
  const entries = [row];
  const { api, play } = show(entries);
  vi.mocked(api.preview).mockResolvedValue({ game: 'two', verified: true, name: 'Oro.nds' });
  vi.mocked(api.accept).mockImplementation(async () => (entries.push({ ...row, id: 'b', game: 'two' }), 'b'));
  await click('Añadir ROM');
  await heading('HeartGold');
  expect(play).not.toHaveBeenCalled();
});
