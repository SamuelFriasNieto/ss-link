import { expect, test } from 'vitest';
import { whyNot } from './cannot-load';

test('sin más pistas, que no se pudo cargar esa ROM', () => {
  expect(whyNot('a.3ds', null, 'es')).toContain('a.3ds');
  expect(whyNot('a.3ds', 'Failed to load', 'en')).toContain("couldn't load the ROM: a.3ds");
});

// Los dos avisos con los que el núcleo de 3DS rechaza un equipo (`02-own-vulkan.patch`).
test.each(['This PC has no graphics card or driver with Vulkan 1.1.', 'Vulkan failed to start.'])(
  '«%s»: qué le falta al equipo y qué se puede hacer',
  (message) => {
    expect(whyNot('a.3ds', message, 'es')).toMatch(/3DS.*Vulkan 1\.1.*controlador/);
    expect(whyNot('a.3ds', message, 'en')).toMatch(/3DS.*Vulkan 1\.1.*driver/);
  },
);
