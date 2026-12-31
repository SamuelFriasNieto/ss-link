import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { blocked, refusal } from './cannot-load';
import { LibretroEmulator } from './emulator';

const code = (err: Error) => (err.cause as { code?: unknown }).code;

test('sin más pistas, que no se pudo cargar esa ROM, y que puede estar dañada', () => {
  expect(refusal('a.3ds', null, 'es').message).toMatch(/a\.3ds.*dañado/);
  expect(refusal('a.3ds', 'Failed to load', 'en').message).toMatch(/couldn't load the ROM: a\.3ds.*damaged/);
  expect(code(refusal('a.3ds', null, 'es'))).toBe('ROM_REJECTED');
});

// Los avisos del núcleo de 3DS: los dos de `02-own-vulkan.patch` y los de Azahar.
test.each([
  ['This PC has no graphics card or driver with Vulkan 1.1.', 'NO_VULKAN', /3DS.*Vulkan 1\.1.*controlador/, /3DS.*Vulkan 1\.1.*driver/],
  ['Vulkan failed to start.', 'NO_VULKAN', /3DS.*Vulkan 1\.1.*controlador/, /3DS.*Vulkan 1\.1.*driver/],
  ['This ROM is encrypted and must be decrypted before use with Azahar.', 'ROM_ENCRYPTED', /cifrada/, /encrypted/],
  ['The game that you are trying to load must be decrypted before being used with Azahar.', 'ROM_ENCRYPTED', /cifrada/, /encrypted/],
  ['This CPU does not support SSE4.2, which is required by this build', 'OLD_CPU', /procesador.*SSE4\.2/, /processor.*SSE4\.2/],
])('«%s»: qué pasa, para el jugador y para las estadísticas', (message, expected, es, en) => {
  const err = refusal('a.3ds', message, 'es', 'win32');
  expect(err.message).toMatch(es);
  expect(refusal('a.3ds', message, 'en', 'win32').message).toMatch(en);
  // Lo que se envía (ADR 0079): el motivo, y lo que dijo el núcleo, que no depende del idioma.
  expect(err.cause).toMatchObject({ code: expected, message });
});

// Allí Vulkan lo pone la app: no hay controlador que actualizar (ADR 0081).
test.each(['This PC has no graphics card or driver with Vulkan 1.1.', 'Vulkan failed to start.'])('«%s», en un Mac', (message) => {
  const err = refusal('a.3ds', message, 'es', 'darwin');
  expect(err.message).toMatch(/3DS.*compilar/);
  expect(refusal('a.3ds', message, 'en', 'darwin').message).toMatch(/3DS.*[Bb]uild/);
  expect(err.cause).toMatchObject({ code: 'NO_VULKAN', message });
});

test('un núcleo que el sistema no deja abrir: qué suele ser en cada uno', () => {
  const why = new Error('no se abre');
  expect(blocked('C:\\app\\azahar_libretro.dll', why, 'en', 'win32').message).toMatch(/Windows.*azahar_libretro\.dll.*Smart App Control.*antivirus/s);
  const mac = blocked('/app/azahar_libretro.dylib', why, 'en', 'darwin').message;
  expect(mac).toMatch(/\(azahar_libretro\.dylib\).*[Bb]uild/);
  expect(mac).not.toMatch(/Windows|antivirus/);
});

test('y con el motivo que da el sistema, sin enseñar la carpeta', () => {
  const dir = mkdtempSync(join(tmpdir(), 'sslink-bloqueado-'));
  const dll = join(dir, 'azahar_libretro.dll');
  writeFileSync(dll, 'esto no es una DLL');
  let err: Error | null = null;
  try {
    new LibretroEmulator(dll, { system: dir, save: dir }, [], { locale: 'en' });
  } catch (e) {
    err = e as Error;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  expect(err?.message).toContain('(azahar_libretro.dll)');
  expect(err?.message).not.toContain(dir);
  expect(err?.cause).toMatchObject({ code: 'CORE_BLOCKED', message: expect.stringMatching(/\S/) });
});
