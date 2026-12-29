import assert from 'node:assert/strict';
import { test } from 'node:test';
import { flashes } from '../src/flashes.ts';

test('un parpadeo negro de uno o dos fotogramas se encuentra, también si se repite', () => {
  assert.deepEqual(flashes([138, 138, 17, 17, 138, 139, 17, 140, 140]), [2, 3, 6]);
});

test('un fundido o una pantalla negra del juego no son un parpadeo', () => {
  assert.deepEqual(flashes([138, 138, 17, 17, 17, 17, 17, 17, 138]), []);
  assert.deepEqual(flashes([138, 110, 80, 50, 20, 17, 17]), []);
});

test('tampoco lo es pasar a una escena más oscura, ni empezar o acabar en negro', () => {
  assert.deepEqual(flashes([138, 138, 40, 40, 40, 40, 40, 40]), []);
  assert.deepEqual(flashes([17, 17, 138, 138, 17]), []);
});

test('los destellos blancos de un combate no son negros: lo de en medio se queda', () => {
  assert.deepEqual(flashes([100, 100, 230, 100, 230, 100, 230, 100, 100]), []);
});
