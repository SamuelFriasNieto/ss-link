import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { refusal } from './cannot-load';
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
  const err = refusal('a.3ds', message, 'es');
  expect(err.message).toMatch(es);
  expect(refusal('a.3ds', message, 'en').message).toMatch(en);
  // Lo que se envía (ADR 0079): el motivo, y lo que dijo el núcleo, que no depende del idioma.
  expect(err.cause).toMatchObject({ code: expected, message });
});

test('un núcleo que Windows no deja abrir: qué suele ser, con lo que dice Windows', () => {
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
  expect(err?.message).toMatch(/Windows.*azahar_libretro\.dll.*Smart App Control.*antivirus/s);
  expect(err?.message).not.toContain(dir);
  expect(err?.cause).toMatchObject({ code: 'CORE_BLOCKED', message: expect.stringMatching(/\S/) });
});
