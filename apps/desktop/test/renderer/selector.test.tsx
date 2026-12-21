// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { Selector } from '../../src/renderer/Selector';
import type { LibraryApi, RomRow } from '../../src/preload/preload';

afterEach(cleanup);
const games = [
  { id: 'one', name: 'Pokémon SoulSilver' },
  { id: 'two', name: 'Pokémon HeartGold' },
];
const row = { name: 'Juego.nds', id: 'a', path: '/a/Juego.nds', game: 'one', missing: false, code: 'IPGS', verified: true };
function show(entries: RomRow[] = []) {
  const api: LibraryApi = {
    cover: async () => null,
    catalog: async () => ({ games, entries }),
    preview: vi.fn(async () => ({ game: 'one', verified: true, name: 'Juego.nds' })),
    accept: vi.fn(async () => 'a'),
    remove: vi.fn(async () => {}),
    path: vi.fn(async () => row.path),
  };
  const play = vi.fn();
  render(<Selector api={api} play={play} />);
  return { api, play };
}
const click = async (text: string) => fireEvent.click(await screen.findByText(text));

test('primera vez, abrir archivo y jugar', async () => {
  const { play } = show();
  await click('Abrir archivo .nds');
  await waitFor(() => expect(play).toHaveBeenCalledWith(row.path));
});
test('última ROM, idioma, elegir otra copia de igual nombre y quitar con confirmación', async () => {
  const { api } = show([row, { ...row, id: 'b', path: '/b/Juego.nds' }]);
  expect(await screen.findByText('Último juego')).toBeTruthy();
  await click('Mis ROMs (2)');
  expect(screen.getAllByText(/Español/).length).toBeGreaterThan(1);
  await click('/a/Juego.nds');
  await click('Jugar');
  await waitFor(() => expect(api.path).toHaveBeenCalledWith('a'));
  await click('Mis ROMs (2)');
  await click('Quitar la ROM seleccionada');
  expect(api.remove).not.toHaveBeenCalled();
  await click('Quitar');
  expect(api.remove).toHaveBeenCalledWith('a');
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
  await click('Jugar');
  await click('Cancelar');
  expect(play).not.toHaveBeenCalled();
  await click('Jugar');
  await click('Usar de todos modos');
  await waitFor(() => expect(play).toHaveBeenCalled());
});
test('una ROM desconocida se explica y no se carga', async () => {
  const { api, play } = show();
  vi.mocked(api.preview).mockRejectedValue(Error("Error invoking remote method 'preview-rom': Error: Juego no compatible"));
  await click('Abrir archivo .nds');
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
