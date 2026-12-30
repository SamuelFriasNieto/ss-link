import { expect, test } from 'vitest';
import { scrub } from '../../src/main/scrub';

test.each([
  ["ENOENT: no such file, open 'C:\\Users\\Ana Pérez\\AppData\\x.json'", "ENOENT: no such file, open '<ruta>"],
  ["EPERM: rename 'C:\\Users\\O'Brien\\a' -> 'C:\\Users\\O'Brien\\b'", "EPERM: rename '<ruta>"],
  ['no abre D:/roms/mi juego.nds', 'no abre <ruta>'],
  ['no abre \\\\servidor\\Ana\\x', 'no abre <ruta>'],
  ['en file:///C:/Users/Ana Pérez/x.js', 'en <ruta>'],
  ['No se pudo saber cuándo se guardó states/Mi Partida/1.state:', 'No se pudo saber cuándo se guardó states/<archivo>'],
  ['No sirve «Pokémon de Ana.nds» aquí', 'No sirve «<archivo>» aquí'],
  ['falla wss://salas.dev/room/ABCD?name=Ana ahora', 'falla <url> ahora'],
  ['el equipo de anita dice no', 'el equipo de <usuario> dice no'],
  ['el equipo de ANITA dice no', 'el equipo de <usuario> dice no'],
  ["Cannot read properties of undefined (reading 'x')", "Cannot read properties of undefined (reading 'x')"],
])('%s', (text, clean) => {
  expect(scrub(text, 'anita')).toBe(clean);
});

test('un usuario corto solo se quita como palabra entera: si no, el mismo error parecería otro', () =>
  expect(scrub('analyze de Ana', 'ana')).toBe('analyze de <usuario>'));

test('un usuario con signos raros no rompe nada', () => expect(scrub('hola a.(b', 'a.(b')).toBe('hola <usuario>'));

test('no envía textos sin fin', () => expect(scrub('a'.repeat(9999), '').length).toBe(500));
