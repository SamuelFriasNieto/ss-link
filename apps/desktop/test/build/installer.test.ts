import { expect, test } from 'vitest';
import { forbiddenFiles, interfaceProblem, notices, previousFiles, releaseVersion, versionProblem } from '../../src/build/installer';

test('la versión tiene que ser X.Y.Z', () => {
  expect(releaseVersion('0.3.0')).toBe('0.3.0');
  expect(() => releaseVersion('v0.3.0')).toThrow(/v0\.3\.0/);
  expect(() => releaseVersion('0.3')).toThrow(/0\.3/);
  expect(() => releaseVersion('0.3.0-beta.1')).toThrow(/beta/); // Squirrel ordena mal las versiones con sufijo
});

test('la app empaquetada tiene que decir su versión, no la de Electron', () => {
  expect(versionProblem('{"version":"0.3.61"}', '0.3.61')).toBeNull();
  expect(versionProblem('{"version":"45.6.1"}', '0.3.61')).toMatch(/45\.6\.1.*0\.3\.61/);
  expect(versionProblem('{}', '0.3.61')).toMatch(/0\.3\.61/);
});

test('en el paquete no puede ir nada privado ni ajeno: ROMs, partidas, BIOS ni secretos', () => {
  const bad = ['x\\Juego.NDS', 'saves/juego.sav', 'saves/juego.sav.bak', 'a.dsv', 'a.srm', 'system/bios7.bin', 'system/BIOS9.bin', 'firmware.bin', '.env', 'conf/.env.local', 'dump.ram'];
  const good = ['ss-link.exe', 'resources/app.asar', 'resources/cores/melondsds_libretro.dll', 'snapshot_blob.bin', 'v8_context_snapshot.bin', 'locales/es.pak', '/dist/main.js'];
  expect(forbiddenFiles([...good, ...bad])).toEqual(bad);
});

test('el aviso de licencias dice qué núcleo exacto va dentro y dónde está el código de las dos cosas', () => {
  const source = 'Sin modificar. Código fuente: https://github.com/JesseTG/melonds-ds/tree/v1.4.0';
  const text = notices({ version: '0.3.0', repoUrl: 'https://github.com/yo/ss-link', core: { version: '1.4.0', source } });
  expect(text).toContain('https://github.com/yo/ss-link/tree/v0.3.0');
  expect(text).toContain('melonDS DS 1.4.0');
  expect(text).toContain(source);
  expect(text).toContain('GPL');
  expect(text).toContain('m-plus-rounded-LICENSE.txt'); // la OFL pide que su licencia vaya con la letra
  expect(text).toContain('Squirrel.Windows'); // su Update.exe se reparte con la app
});

test('con el núcleo propio, el aviso dice dónde están sus cambios y no que va sin modificar (ADR 0032)', () => {
  const source = 'Con los cambios de ss-link: https://github.com/yo/ss-link/releases/tag/core-1.4.0-sslink.1';
  const text = notices({ version: '0.4.0', repoUrl: 'https://github.com/yo/ss-link', core: { version: '1.4.0-sslink.1', source } });
  expect(text).toContain('melonDS DS 1.4.0-sslink.1');
  expect(text).toContain(source);
  expect(text).not.toContain('Sin modificar');
  expect(text).not.toContain('melonds-ds/tree/v1.4.0-sslink.1'); // esa etiqueta no existe
});

test('una ventana que abre vacía o rota no vale para repartir', () => {
  expect(interfaceProblem('Cargar ROM\nSin ROM cargada\nSALA')).toBeNull();
  expect(interfaceProblem('')).toMatch(/vacía/);
  expect(interfaceProblem('algo raro')).toMatch(/algo raro/);
});

test('de la versión anterior hacen falta su lista y su paquete completo, no su instalador ni sus diferenciales', () => {
  const full = 'sslink-0.3.0-full.nupkg';
  expect(previousFiles(['sslink-0.3.0-delta.nupkg', full, 'RELEASES', 'ss-link-Setup.exe'])).toEqual({ list: 'RELEASES', full });
  // Sin la lista, Squirrel no crea el diferencial y no avisa.
  expect(() => previousFiles([full])).toThrow(/RELEASES/);
  expect(() => previousFiles(['RELEASES'])).toThrow(/completo/);
  expect(() => previousFiles(['RELEASES', 'a-0.3.0-full.nupkg', 'a-0.2.0-full.nupkg'])).toThrow(/completo/);
});
