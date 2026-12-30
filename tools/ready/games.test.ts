import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { cartridge } from '@ss-link/system-3ds/testing';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { findRoms, findSaves } from './games';

let dir: string;
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'ready-'))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

/** Un cartucho de mentira: su código va en 0x0c. */
function rom(path: string, code: string) {
  mkdirSync(join(dir, path, '..'), { recursive: true });
  writeFileSync(join(dir, path), Buffer.concat([Buffer.alloc(12), Buffer.from(code), Buffer.alloc(16)]));
}

test('las ROMs se conocen por su código, se llamen como se llamen, también una carpeta más adentro', async () => {
  rom('una.nds', 'IPGS');
  rom('Pokemon - Edicion Platino (Spain)/3787.NDS', 'CPUS');
  rom('a/b/c/lejos.nds', 'ADAS');
  writeFileSync(join(dir, 'rota.nds'), 'x');
  writeFileSync(join(dir, 'otra.zip'), 'IPGE');
  const found = await findRoms([dir, join(dir, 'no-existe')]);
  expect([...found.keys()].sort()).toEqual(['CPUS', 'IPGS']);
  expect(found.get('IPGS')).toBe(join(dir, 'una.nds'));
});

test('las de 3DS, por el código de su cabecera; las cifradas no valen', async () => {
  writeFileSync(join(dir, 'y.3ds'), cartridge());
  writeFileSync(join(dir, 'x.CCI'), cartridge({ productCode: 'CTR-P-EKJA' }));
  writeFileSync(join(dir, 'cifrada.3ds'), cartridge({ productCode: 'CTR-P-ABCE', encrypted: 'yes' }));
  writeFileSync(join(dir, 'rota.3ds'), 'x');
  expect([...(await findRoms([dir]))].sort()).toEqual([
    ['EK2A', join(dir, 'y.3ds')],
    ['EKJA', join(dir, 'x.CCI')],
  ]);
});

test('las de GBA, también por el de su cabecera, que va en otro sitio', async () => {
  const header = Buffer.alloc(0xc0);
  header.write('BPES', 0xac);
  header[0xb2] = 0x96;
  writeFileSync(join(dir, 'esmeralda.GBA'), header);
  writeFileSync(join(dir, 'rota.gba'), Buffer.alloc(0xc0));
  expect([...(await findRoms([dir]))]).toEqual([['BPES', join(dir, 'esmeralda.GBA')]]);
});

test('las partidas fijas, por el código del juego', () => {
  writeFileSync(join(dir, 'IPGS.sav'), '');
  writeFileSync(join(dir, 'notas.txt'), '');
  expect([...findSaves(dir)]).toEqual([['IPGS', join(dir, 'IPGS.sav')]]);
  expect(findSaves(join(dir, 'no-existe')).size).toBe(0);
});
