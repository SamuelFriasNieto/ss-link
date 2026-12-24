import { describe, expect, test } from 'vitest';
import { COLUMN } from '../../src/renderer/features';
import { movePanel, PANEL_NAMES, panelOrder } from '../../src/renderer/layout';

const FACTORY = ['encounter-panel', 'room', 'friend-panel', 'status-panel', 'wild-panel', 'item-panel', 'chat'];

test('cada panel de la columna tiene su nombre en Disposición', () => {
  expect(Object.keys(PANEL_NAMES).sort()).toEqual([...COLUMN].sort());
});

describe('panelOrder', () => {
  test('sin nada guardado, el de fábrica', () => {
    expect(panelOrder([])).toEqual(FACTORY);
  });

  test('el guardado manda; lo repetido y lo que ya no existe no cuenta', () => {
    expect(panelOrder(['chat', 'status-panel', 'chat', 'quitado', 'room', 'friend-panel', 'encounter-panel'])).toEqual(['chat', 'status-panel', 'wild-panel', 'item-panel', 'room', 'friend-panel', 'encounter-panel']);
  });

  test('un panel que no estaba cuando se guardó entra detrás del que lleva delante de fábrica', () => {
    expect(panelOrder(['chat', 'status-panel', 'room', 'encounter-panel'])).toEqual(['chat', 'status-panel', 'wild-panel', 'item-panel', 'room', 'friend-panel', 'encounter-panel']);
  });

  test('si el que falta es el primero de fábrica, va el primero', () => {
    expect(panelOrder(['chat', 'room', 'friend-panel', 'status-panel'])).toEqual(['encounter-panel', 'chat', 'room', 'friend-panel', 'status-panel', 'wild-panel', 'item-panel']);
  });
});

describe('movePanel', () => {
  test('pone el panel en el sitio pedido', () => {
    expect(movePanel(FACTORY, 'chat', 1)).toEqual(['encounter-panel', 'chat', 'room', 'friend-panel', 'status-panel', 'wild-panel', 'item-panel']);
    expect(movePanel(FACTORY, 'encounter-panel', 2)).toEqual(['room', 'friend-panel', 'encounter-panel', 'status-panel', 'wild-panel', 'item-panel', 'chat']);
  });

  test('no se sale por los extremos', () => {
    expect(movePanel(FACTORY, 'encounter-panel', -1)).toEqual(FACTORY);
    expect(movePanel(FACTORY, 'chat', 9)).toEqual(FACTORY);
  });
});
