import { describe, expect, test } from 'vitest';
import { COLUMN, IN_HERE } from '../../src/renderer/features';
import { movePanel, PANEL_NAMES, panelOrder, ROOM_PARTS } from '../../src/renderer/layout';

const FACTORY = ['here', 'room'];

test('cada panel de la columna y cada pieza de «Dónde estás» y de la sala tiene su nombre en Disposición', () => {
  expect(Object.keys(PANEL_NAMES).sort()).toEqual([...COLUMN, ...Object.keys(IN_HERE), ...ROOM_PARTS].sort());
});

describe('panelOrder', () => {
  test('sin nada guardado, el de fábrica', () => {
    expect(panelOrder([])).toEqual(FACTORY);
  });

  test('el guardado manda; lo repetido y lo que ya no va en la columna (los paneles de antes) no cuenta', () => {
    expect(panelOrder(['chat', 'room', 'status-panel', 'room', 'here', 'friend-panel'])).toEqual(['room', 'here']);
  });

  test('un panel que no estaba cuando se guardó entra detrás del que lleva delante de fábrica', () => {
    expect(panelOrder(['here'])).toEqual(FACTORY);
  });

  test('si el que falta es el primero de fábrica, va el primero', () => {
    expect(panelOrder(['room'])).toEqual(FACTORY);
  });
});

describe('movePanel', () => {
  test('pone el panel en el sitio pedido', () => {
    expect(movePanel(FACTORY, 'room', 0)).toEqual(['room', 'here']);
    expect(movePanel(['a', 'b', 'c', 'd'], 'b', 2)).toEqual(['a', 'c', 'b', 'd']);
  });

  test('no se sale por los extremos', () => {
    expect(movePanel(FACTORY, 'here', -1)).toEqual(FACTORY);
    expect(movePanel(FACTORY, 'room', 9)).toEqual(FACTORY);
  });
});
