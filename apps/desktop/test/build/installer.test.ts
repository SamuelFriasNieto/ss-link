import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { forbiddenFiles, interfaceProblem, notices, previousFiles, releaseVersion, versionProblem } from '../../src/build/installer';
import { texts } from '../../src/texts';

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
  const bad = [
    'x\\Juego.NDS',
    'x\\Juego.3DS',
    'x\\Juego.GBA',
    'a.cci',
    'a.cxi',
    'a.cia',
    'saves/juego.sav',
    'saves/juego.sav.bak',
    'a.dsv',
    'a.srm',
    'system/bios7.bin',
    'system/BIOS9.bin',
    'firmware.bin',
    '.env',
    'conf/.env.local',
    'dump.ram',
  ];
  const good = [
    'ss-link.exe',
    'resources/app.asar',
    'resources/cores/melondsds_libretro.dll',
    'snapshot_blob.bin',
    'v8_context_snapshot.bin',
    'locales/es.pak',
    '/dist/main.js',
  ];
  expect(forbiddenFiles([...good, ...bad])).toEqual(bad);
});

test('el aviso de licencias dice qué núcleo exacto va dentro y dónde está el código de las dos cosas', () => {
  const source = 'Sin modificar. Código fuente: https://github.com/JesseTG/melonds-ds/tree/v1.4.0';
  const text = notices({
    version: '0.3.0',
    repoUrl: 'https://github.com/yo/ss-link',
    cores: [{ name: 'melonDS DS', version: '1.4.0', source, license: 'GNU GPL, versión 3 o posterior', licenseFile: 'melondsds-LICENSE.txt' }],
  });
  expect(text).toContain('https://github.com/yo/ss-link/tree/v0.3.0');
  expect(text).toContain('melonDS DS 1.4.0');
  expect(text).toContain(source);
  expect(text).toContain('GPL');
  expect(text).toContain('figtree-LICENSE.txt'); // la OFL pide que su licencia vaya con la letra
  expect(text).toContain('Squirrel.Windows'); // su Update.exe se reparte con la app
});

test('con el núcleo propio, el aviso dice dónde están sus cambios y no que va sin modificar (ADR 0032)', () => {
  const source = 'Con los cambios de ss-link: https://github.com/yo/ss-link/releases/tag/core-1.4.0-sslink.1';
  const text = notices({
    version: '0.4.0',
    repoUrl: 'https://github.com/yo/ss-link',
    cores: [{ name: 'melonDS DS', version: '1.4.0-sslink.1', source, license: 'GNU GPL, versión 3 o posterior', licenseFile: 'melondsds-LICENSE.txt' }],
  });
  expect(text).toContain('melonDS DS 1.4.0-sslink.1');
  expect(text).toContain(source);
  expect(text).not.toContain('Sin modificar');
  expect(text).not.toContain('melonds-ds/tree/v1.4.0-sslink.1'); // esa etiqueta no existe
});

test('cada núcleo que va dentro sale en el aviso, con su licencia y su código (ADR 0073 y 0080)', () => {
  const core = (name: string) => ({ name, version: `${name}-1`, source: `código de ${name}`, license: `Licencia ${name}`, licenseFile: `${name}-LICENSE.txt` });
  const text = notices({ version: '0.4.0', repoUrl: 'https://github.com/yo/ss-link', cores: [core('uno'), core('dos')] });
  for (const name of ['uno', 'dos']) {
    expect(text).toMatch(new RegExp(`- ${name} ${name}-1, un núcleo de emulador\\. Licencia ${name} \\(${name}-LICENSE\\.txt\\)`));
    expect(text).toContain(`código de ${name}`);
  }
});

test('una ventana que abre vacía o rota no vale para repartir', () => {
  expect(interfaceProblem('')).toMatch(/vacía/);
  expect(interfaceProblem('algo raro')).toMatch(/algo raro/);
});

test('la app empaquetada vale en cualquiera de sus idiomas: sale en el de Windows, y el de la CI está en inglés', () => {
  const tryInstaller = readFileSync(new URL('../../scripts/try-installer.ps1', import.meta.url), 'utf8');
  for (const { home } of Object.values(texts)) {
    expect(interfaceProblem(`ss-link\n${home.start}`)).toBeNull();
    expect(tryInstaller).toContain(home.start);
  }
});

test('de la versión anterior hacen falta su lista y su paquete completo, no su instalador ni sus diferenciales', () => {
  const full = 'sslink-0.3.0-full.nupkg';
  expect(previousFiles(['sslink-0.3.0-delta.nupkg', full, 'RELEASES', 'ss-link-Setup.exe'])).toEqual({ list: 'RELEASES', full });
  // Sin la lista, Squirrel no crea el diferencial y no avisa.
  expect(() => previousFiles([full])).toThrow(/RELEASES/);
  expect(() => previousFiles(['RELEASES'])).toThrow(/completo/);
  expect(() => previousFiles(['RELEASES', 'a-0.3.0-full.nupkg', 'a-0.2.0-full.nupkg'])).toThrow(/completo/);
});
