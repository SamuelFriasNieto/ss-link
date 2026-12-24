import { describe, expect, test } from 'vitest';
import { COLUMN, IN_STRIP } from '../../src/renderer/features';
import { movePanel, PANEL_NAMES, panelOrder } from '../../src/renderer/layout';

const FACTORY = ['room', 'friend-panel', 'status-panel', 'chat'];

test('cada panel de la columna y cada pieza de la tira tiene su nombre en Disposición', () => {
  expect(Object.keys(PANEL_NAMES).sort()).toEqual([...COLUMN, ...Object.keys(IN_STRIP)].sort());
});

describe('panelOrder', () => {
  test('sin nada guardado, el de fábrica', () => {
    expect(panelOrder([])).toEqual(FACTORY);
  });

  test('el guardado manda; lo repetido y lo que ya no va en la columna no cuenta', () => {
    expect(panelOrder(['chat', 'status-panel', 'chat', 'quitado', 'room', 'friend-panel', 'encounter-panel'])).toEqual(['chat', 'status-panel', 'room', 'friend-panel']);
  });

  test('un panel que no estaba cuando se guardó entra detrás del que lleva delante de fábrica', () => {
    expect(panelOrder(['chat', 'status-panel', 'room'])).toEqual(['chat', 'status-panel', 'room', 'friend-panel']);
  });

  test('si el que falta es el primero de fábrica, va el primero', () => {
    expect(panelOrder(['chat', 'friend-panel', 'status-panel'])).toEqual(['room', 'chat', 'friend-panel', 'status-panel']);
  });
});

describe('movePanel', () => {
  test('pone el panel en el sitio pedido', () => {
    expect(movePanel(FACTORY, 'chat', 1)).toEqual(['room', 'chat', 'friend-panel', 'status-panel']);
    expect(movePanel(FACTORY, 'room', 2)).toEqual(['friend-panel', 'status-panel', 'room', 'chat']);
  });

  test('no se sale por los extremos', () => {
    expect(movePanel(FACTORY, 'room', -1)).toEqual(FACTORY);
    expect(movePanel(FACTORY, 'chat', 9)).toEqual(FACTORY);
  });
});
