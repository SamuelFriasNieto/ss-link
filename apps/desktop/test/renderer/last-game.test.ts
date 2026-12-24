import { partyMon } from '@ss-link/family-pokemon/testing';
import { beforeEach, expect, test } from 'vitest';
import { LastGameWatcher, loadLastGame, saveLastGame, type LastGame } from '../../src/renderer/last-game';

/** Los canales de las funcionalidades: `send` simula lo que manda su lógica. */
function channels() {
  const listeners: Record<string, ((m: unknown) => void)[]> = {};
  const asked: unknown[] = [];
  return {
    asked,
    channel: (id: string) => ({ post: (m: unknown) => void asked.push(m), on: (cb: (m: unknown) => void) => ((listeners[id] ??= []).push(cb), { dispose() {} }) }),
    send: (id: string, m: unknown) => listeners[id]?.forEach((cb) => cb(m)),
  };
}
const mon = partyMon({ pid: 1, species: 387, nickname: 'Tortu', level: 14, hp: 20, maxHp: 40 });
const sprite = { width: 1, height: 1, rgba: new Uint8Array([1, 2, 3, 4]) };
const picture = { png: 'AAAA', ratio: 4 / 3 };
const camera = () => ({ kept: 0, keep() { this.kept++; }, picture: () => picture });

const store = new Map<string, string>();
const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
beforeEach(() => store.clear());

test('junta el sitio, el equipo y sus dibujos según llegan', () => {
  const c = channels();
  const w = new LastGameWatcher(c.channel, camera());
  expect(w.at(5)).toEqual({ at: 5, place: null, team: [], picture });
  c.send('wild-panel', { place: 'Ruta 201', groups: [] });
  c.send('wild-panel', { t: 'areas', areas: null }); // del mismo canal, y no dice dónde está
  c.send('status-panel', { party: { mons: [mon], source: 'engine' } });
  c.send('status-panel', { party: { mons: [mon], source: 'engine' } });
  expect(c.asked).toEqual([{ t: 'sprites', looks: [{ species: 387, form: 0, egg: false }] }]); // una sola vez
  c.send('status-panel', { t: 'sprite', key: '387.0.p', sprite });
  expect(w.at(9)).toEqual({ at: 9, place: 'Ruta 201', team: [{ name: 'Tortu', egg: false, hp: 20, maxHp: 40, sprite }], picture });
});

test('un equipo que no se puede leer no borra el de antes; sin sitio, no se inventa', () => {
  const c = channels();
  const w = new LastGameWatcher(c.channel, camera());
  c.send('status-panel', { party: { mons: [mon], source: 'engine' } });
  c.send('status-panel', { party: { reason: 'Aún no hay partida' } });
  c.send('wild-panel', { place: 'Ruta 201', groups: [] });
  c.send('wild-panel', { reason: 'Este mapa no se conoce' });
  expect(w.at(1)).toMatchObject({ place: null, team: [{ name: 'Tortu' }] });
});

test('se queda con la imagen de cuando el mapa está libre, sin el menú de guardar', () => {
  const c = channels();
  const cam = camera();
  new LastGameWatcher(c.channel, cam);
  const party = { mons: [mon], source: 'engine' };
  for (const care of ['not-on-field', 'battle', 'unsupported', undefined]) c.send('status-panel', { party, care });
  expect(cam.kept).toBe(0);
  c.send('status-panel', { party, care: null });
  c.send('status-panel', { party, care: 'healthy' });
  expect(cam.kept).toBe(2);
});

const last: LastGame = { at: 1_000_000, place: 'Ruta 201', team: [{ name: 'Tortu', egg: false, hp: 20, maxHp: 40, sprite }], picture };

test('se recuerda por ROM', () => {
  saveLastGame(storage, 'a', last);
  expect(loadLastGame(storage, 'a', last.at + 200)).toEqual(last);
  expect(loadLastGame(storage, 'b', last.at)).toBeNull();
});

test('si la partida del disco es de otro momento, no vale: diría algo que ya no es', () => {
  saveLastGame(storage, 'a', last);
  expect(loadLastGame(storage, 'a', last.at + 3_600_000)).toBeNull();
  expect(loadLastGame(storage, 'a', null)).toBeNull();
});

test.each([
  ['esto no es JSON'],
  ['null'],
  [JSON.stringify({ ...last, team: 'nadie' })],
  [JSON.stringify({ ...last, picture: { png: 7, ratio: 0 } })],
  [JSON.stringify({ ...last, team: [{ name: 'Tortu', egg: false, hp: 1, maxHp: 1, sprite: { width: 32, height: 32, rgba: 'AAAA' } }] })],
])('lo que no se entiende se olvida (%#)', (text) => {
  store.set('sslink.last.a', text);
  expect(loadLastGame(storage, 'a', last.at)).toBeNull();
});

test('si no cabe, la app sigue', () => {
  expect(() => saveLastGame({ ...storage, setItem: () => { throw new Error('lleno'); } }, 'a', last)).not.toThrow();
});
