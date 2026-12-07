// @vitest-environment jsdom
import { beforeEach, expect, test } from 'vitest';
import { renderPanel } from '../../src/renderer/panel';

let el: HTMLElement;

beforeEach(() => {
  document.body.innerHTML = '<section id="panel"></section>';
  el = document.querySelector('#panel')!;
});

test('sin tabla ni datos: aviso y guiones', () => {
  renderPanel(el, { mapId: null, x: null, y: null, party: [], partySource: 'none' }, 'IPGS', false);
  expect(el.textContent).toContain('Sin tabla de direcciones para IPGS');
  expect(el.textContent).toContain('—');
  expect(el.textContent).toContain('Sin equipo');
});

test('con datos: mapa, coordenadas y equipo', () => {
  renderPanel(
    el,
    { mapId: 41, x: 12, y: 7, party: [{ pid: 1, species: 155, nickname: 'Fuego', level: 5, hp: 18, maxHp: 20 }], partySource: 'auto' },
    'IPGS',
    true,
  );
  const text = el.textContent!;
  expect(text).toContain('Fuego (Cyndaquil) Nv. 5');
  expect(text).toContain('PS 18/20');
  expect(text).toContain('equipo encontrado automáticamente');
  expect(text).toContain('41');
  expect(text).toContain('12');
  expect(text).not.toContain('Sin tabla');
});

test('equipo desde la tabla: sin la etiqueta de automático', () => {
  renderPanel(
    el,
    { mapId: 1, x: 1, y: 1, party: [{ pid: 1, species: 1, nickname: 'Bulbasaur', level: 3, hp: 5, maxHp: 5 }], partySource: 'table' },
    'IPGS',
    true,
  );
  expect(el.textContent).not.toContain('automáticamente');
  expect(el.textContent).toContain('Bulbasaur (Bulbasaur) Nv. 3');
});

test('no interpreta HTML en los motes', () => {
  renderPanel(
    el,
    { mapId: 1, x: 1, y: 1, party: [{ pid: 1, species: 1, nickname: '<b>x</b>', level: 3, hp: 5, maxHp: 5 }], partySource: 'table' },
    'IPGS',
    true,
  );
  expect(el.querySelector('b')).toBeNull();
});
