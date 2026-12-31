import type { Locale } from '@ss-link/core';
import { expect, test } from 'vitest';
import { key, LibrarySession, RomLibrary, type Entry } from '../../src/main/rom-library';

const a = '/uno/Juego.nds';
const b = '/dos/Juego.nds';
const c = '/tres/Juego.nds';

function setup(last?: string, locale: Locale = 'es') {
  let disk: Entry[] | undefined;
  const files = new Set([a, b, c]);
  const saves = new Map<string, number>();
  const questions: string[][] = [];
  const messages: string[] = [];
  const answers: number[] = [];
  const store = {
    read: () => disk,
    write: (entries: Entry[]) => {
      disk = structuredClone(entries);
    },
    exists: (path: string) => files.has(path),
    inspect: async (path: string) => ({ path, sha1: 'a'.repeat(40), game: 'Plata', version: 'es' }),
    saves: () => saves,
    stateAndBackupNames: () => [],
    ask: async (message: string, choices: string[]) => {
      messages.push(message);
      questions.push(choices);
      return answers.shift() ?? -1;
    },
  };
  const lib = new RomLibrary(store, () => locale);
  return { lib, store, files, saves, messages, questions, answers, start: () => lib.migrate(last) };
}

test('migra una sola vez sin adoptar otras partidas', async () => {
  const s = setup(a);
  s.saves.set('Juego', 1).set('Otro', 2);
  await s.start();
  await s.lib.migrate(b);
  expect(s.store.read()).toEqual([expect.objectContaining({ path: a, save: 'Juego', removed: false })]);
  expect(s.questions).toHaveLength(0);
});

test.each([undefined, '/perdida.nds'])('sin última ROM disponible (%s), reserva y pregunta', async (last) => {
  const s = setup(last);
  s.saves.set('Juego', 1).set('Juego (2)', 2);
  await s.start();
  expect(s.store.read()).toEqual([]);
  expect(await s.lib.add(a)).toBeNull();
  s.answers.push(1);
  expect((await s.lib.add(a))?.save).toBe('Juego (3)');
  expect((await s.lib.add(b, true))?.save).toBe('Juego');
  expect(s.questions).toHaveLength(2);
});

test('la partida anterior se puede aceptar', async () => {
  const s = setup();
  s.saves.set('Juego', 1);
  await s.start();
  s.answers.push(0);
  expect((await s.lib.add(a))?.save).toBe('Juego');
});

test('misma ruta, elegir la existente o añadir copia independiente', async () => {
  const s = setup(a);
  await s.start();
  const original = await s.lib.add(a);
  s.answers.push(0, 1);
  expect((await s.lib.add(b))?.id).toBe(original?.id);
  expect((await s.lib.add(b))?.save).toBe('Juego (2)');
  expect((await s.lib.add(b))?.save).toBe('Juego (2)');
  expect(s.questions).toHaveLength(2);
});

test('localizar conserva la partida solo con la huella correcta', async () => {
  const s = setup(a);
  await s.start();
  const old = s.store.read()![0];
  s.files.delete(a);
  const same = s.store.inspect;
  s.store.inspect = async (path) => ({ ...(await same(path)), sha1: 'b'.repeat(40) });
  expect(await s.lib.locate(old.id, b)).toBeNull();
  expect(s.store.read()).toEqual([old]);
  s.answers.push(0);
  expect((await s.lib.locate(old.id, b))?.save).toBe('Juego (2)');
  s.store.inspect = same;
  expect(await s.lib.locate(old.id, c)).toMatchObject({ id: old.id, save: 'Juego', path: c });
});

test('las quitadas reservan nombre y se recuperan por elección, incluso con varias', async () => {
  const s = setup(a);
  await s.start();
  const first = s.store.read()![0];
  s.lib.remove(first.id);
  s.answers.push(1);
  const second = (await s.lib.add(b))!;
  expect(second.save).toBe('Juego (2)');
  s.lib.remove(second.id);
  expect(await s.lib.add(c)).toBeNull();
  expect(s.questions.at(-1)).toHaveLength(3);
  s.answers.push(1);
  expect(await s.lib.add(c)).toMatchObject({ id: second.id, save: second.save, removed: false });
});

test('si falla la escritura no queda una asociación en memoria', async () => {
  const s = setup();
  await s.start();
  s.store.write = () => {
    throw Error('disco lleno');
  };
  await expect(s.lib.add(a)).rejects.toThrow(/disco lleno/);
  expect(s.store.read()).toEqual([]);
});

test('ofrece también las quitadas si queda una copia activa', async () => {
  const s = setup(a);
  await s.start();
  const copy = (await s.lib.add(b, true))!;
  s.lib.remove(copy.id);
  s.answers.push(1);
  expect((await s.lib.add(c))?.id).toBe(copy.id);
});

test('una copia puede usar un guardado antiguo de su mismo nombre por elección explícita', async () => {
  const s = setup(a);
  await s.start();
  s.saves.set('Copia', 1);
  s.answers.push(1);
  expect((await s.lib.add('/Copia.nds'))?.save).toBe('Copia');
  expect(s.questions[0].join()).toContain('Copia.sav');
});

test('la barra recuerda la elegida y el motor recibe su partida, sin volver a preguntar', async () => {
  const s = setup();
  const session = new LibrarySession(s.lib, a);
  s.answers.push(0);
  await session.preview(b);
  expect((await session.accept())?.path).toBe(a);
  expect(await session.load(a)).toMatchObject({ save: 'Juego' });
  expect(await session.load(b, true)).toMatchObject({ save: 'Juego (2)' });
  expect(s.questions).toHaveLength(1);
});

test('dos aperturas simultáneas no pueden asignar el mismo nombre', async () => {
  const s = setup();
  const session = new LibrarySession(s.lib);
  const [first, second] = await Promise.all([session.load(a, true), session.load(b, true)]);
  expect(first.save).not.toBe(second.save);
});

test('no entrega al motor una asociación si falla la migración', async () => {
  const s = setup();
  s.store.write = () => {
    throw Error('disco lleno');
  };
  const session = new LibrarySession(s.lib, a);
  await expect(session.load(a)).rejects.toThrow('disco lleno');
});

test('el selector solo abre ids activos y conserva la partida al localizar', async () => {
  const s = setup(a);
  const session = new LibrarySession(s.lib, a);
  const [first] = await session.list();
  expect(first).toMatchObject({ name: 'Juego.nds', missing: false });
  s.files.delete(a);
  expect((await session.list())[0].missing).toBe(true);
  await session.preview(b);
  expect(await session.accept(first.id)).toMatchObject({ id: first.id, save: 'Juego', path: b });
  expect(await session.path(first.id)).toBe(b);
  await session.remove(first.id);
  expect(await session.list()).toEqual([]);
  await expect(session.path(first.id)).rejects.toThrow();
  await expect(session.path('/archivo.nds')).rejects.toThrow();
});

test('la confirmación solo sirve para el archivo mostrado', async () => {
  const s = setup();
  const session = new LibrarySession(s.lib);
  await session.preview(a);
  const inspect = s.store.inspect;
  s.store.inspect = async (path) => ({ ...(await inspect(path)), sha1: 'b'.repeat(40) });
  await expect(session.accept()).rejects.toThrow(/cambiado/);
  expect(s.store.read()).toEqual([]);
});

test.runIf(process.platform === 'win32')('el diálogo y --rom pueden usar separadores distintos', async () => {
  const s = setup();
  await s.start();
  const added = await s.lib.add('C:/roms/Juego.nds');
  expect((await s.lib.add('C:\\roms\\Juego.nds'))?.id).toBe(added?.id);
  expect(s.store.read()).toHaveLength(1);
});

test('en Windows, un archivo es el mismo con otras mayúsculas u otros separadores', () => {
  expect(key('C:/Roms/Juego.nds', 'win32')).toBe(key('c:\\ROMS\\juego.nds', 'win32'));
  expect(key('Pokémon'.normalize('NFC'), 'win32')).not.toBe(key('Pokémon'.normalize('NFD'), 'win32'));
});

test('en macOS, con otras mayúsculas o la tilde escrita de otra manera; pero «\\» es una letra más', () => {
  expect(key('/Users/ana/Diamond.nds', 'darwin')).toBe(key('/users/ANA/diamond.nds', 'darwin'));
  expect(key('Pokémon'.normalize('NFC'), 'darwin')).toBe(key('POKÉMON'.normalize('NFD'), 'darwin'));
  for (const eszett of ['ß', 'ẞ']) expect(key(`Wei${eszett}e Edition`, 'darwin')).toBe(key('WEISSE Edition', 'darwin')); // para su disco, también
  expect(key('a\\b', 'darwin')).not.toBe(key('a/b', 'darwin'));
});

test('una entrada quitada no se puede volver a abrir con la ruta anterior', async () => {
  const s = setup(a);
  const session = new LibrarySession(s.lib, a);
  const [entry] = await session.list();
  const path = await session.path(entry.id);
  await session.remove(entry.id);
  await expect(session.load(path)).rejects.toThrow(/selector/);
});

test('la lista dice cuándo se guardó cada partida', async () => {
  const s = setup();
  await s.start();
  await s.lib.add(a);
  expect(s.lib.list()[0].savedAt).toBeNull();
  s.saves.set('Juego', 77);
  expect(s.lib.list()[0].savedAt).toBe(77);
});

test('pregunta en el idioma de la app, con la fecha también', async () => {
  const at = new Date(2026, 11, 13, 18, 5).getTime();
  const [es, en] = [setup(undefined, 'es'), setup(undefined, 'en')];
  for (const s of [es, en]) {
    s.saves.set('Juego', at);
    await s.start();
    await s.lib.add(a);
  }
  expect(es.messages).toEqual(['Hay una partida de antes, Juego.sav (13/12/2026, 18:05:00). ¿Usarla con esta ROM?']);
  expect(en.messages[0]).toMatch(/^There is a save from before, Juego\.sav \(12\/13\/2026, 6:05:00\sPM\)\. Use it with this ROM\?$/);
  expect(en.questions[0]).toEqual([expect.stringMatching(/^Use Juego\.sav/), 'New save']);
  await expect(en.lib.locate('x', a)).rejects.toThrow('Only a missing ROM can be located');
});

test.each([
  ['un juego sin motor', async (path: string) => ({ path, sha1: 'a'.repeat(40), game: null, version: null }), 'unsupported_rom'],
  ['un archivo que no se puede leer', () => Promise.reject(new Error('cabecera rota')), 'unreadable_rom'],
] as const)('elegir %s se cuenta para las estadísticas, y sigue fallando', async (_name, inspect, why) => {
  const s = setup();
  await s.start();
  const rejected: string[][] = [];
  const lib = new RomLibrary({ ...s.store, inspect, rejected: (...args) => void rejected.push(args) }, () => 'es');
  await expect(lib.preview(a)).rejects.toThrow();
  expect(rejected).toEqual([[why, a]]);
});
