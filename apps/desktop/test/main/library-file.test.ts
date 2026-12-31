import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, onTestFinished, test } from 'vitest';
import { desktopLibrary } from '../../src/main/library-file';
import { plugins } from '../../src/plugins';
import { romWithCode } from '../engine/fakes';

function setup() {
  const root = mkdtempSync(join(tmpdir(), 'ss-library-'));
  const path = join(root, 'Juego.nds');
  writeFileSync(path, romWithCode('IPGS'));
  const file = join(root, 'rom-library.json');
  const lib = desktopLibrary(
    root,
    async () => -1,
    () => 'es',
    plugins,
  );
  return { root, path, file, lib, cleanup: () => rmSync(root, { recursive: true, force: true }) };
}

test('la lista sobrevive al reinicio y --rom respeta una partida reservada', async ({ onTestFinished }) => {
  const s = setup();
  onTestFinished(s.cleanup);
  mkdirSync(join(s.root, 'saves'));
  const save = join(s.root, 'saves/Juego.sav');
  writeFileSync(save, 'partida');
  await s.lib.migrate();
  expect(await s.lib.add(s.path)).toBeNull();
  const entry = await s.lib.add(s.path, true);
  expect(entry).toMatchObject({ save: 'Juego', game: 'soul-silver', version: expect.any(String) });
  const again = desktopLibrary(
    s.root,
    async () => -1,
    () => 'es',
    plugins,
  );
  expect((await again.add(s.path))?.id).toBe(entry?.id);
  expect(readFileSync(save, 'utf8')).toBe('partida');
});

test.for(process.platform === 'darwin' ? ['../Juego'] : ['../Juego', '..\\Juego', 'C:Juego'])(
  'una lista dañada (%s) no se sustituye ni permite salir de saves',
  async (save, { onTestFinished }) => {
    const s = setup();
    onTestFinished(s.cleanup);
    await s.lib.migrate(s.path);
    const bad = readFileSync(s.file, 'utf8').replace('"Juego"', JSON.stringify(save));
    writeFileSync(s.file, bad);
    await expect(s.lib.add(s.path)).rejects.toThrow();
    expect(readFileSync(s.file, 'utf8')).toBe(bad);
  },
);

test('la última ROM ilegible no impide abrir otra ni adopta su partida', async ({ onTestFinished }) => {
  const s = setup();
  onTestFinished(s.cleanup);
  const old = join(s.root, 'Rota.nds');
  writeFileSync(old, '');
  mkdirSync(join(s.root, 'saves'));
  writeFileSync(join(s.root, 'saves/Rota.sav'), 'anterior');
  await s.lib.migrate(old);
  expect((await s.lib.add(s.path, true))?.save).toBe('Juego');
  writeFileSync(old, romWithCode('IPGS'));
  expect(await s.lib.add(old)).toBeNull();
  expect(readFileSync(join(s.root, 'saves/Rota.sav'), 'utf8')).toBe('anterior');
});

test('los estados y las copias de seguridad sin .sav también reservan su nombre', async ({ onTestFinished }) => {
  const s = setup();
  onTestFinished(s.cleanup);
  const dir = join(s.root, 'states/Juego');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, '1.state'), 'estado');
  mkdirSync(join(s.root, 'saves'));
  writeFileSync(join(s.root, 'saves/Juego (2).sav.bak'), 'anterior');
  writeFileSync(join(s.root, 'saves/Juego (3).sav.estado.bak'), 'anterior');
  writeFileSync(join(s.root, 'saves/Juego (4).sav.reparada.bak'), 'anterior');
  await s.lib.migrate();
  expect((await s.lib.add(s.path, true))?.save).toBe('Juego (5)');
  expect(readFileSync(join(dir, '1.state'), 'utf8')).toBe('estado');
});

test.runIf(process.platform === 'darwin')(
  'en macOS, una partida con otras mayúsculas es la de esta ROM: pregunta en vez de pisarla',
  async ({ onTestFinished }) => {
    const s = setup();
    onTestFinished(s.cleanup);
    mkdirSync(join(s.root, 'saves'));
    writeFileSync(join(s.root, 'saves/JUEGO.sav'), 'partida');
    await s.lib.migrate();
    expect(await s.lib.add(s.path)).toBeNull();
    const entry = await s.lib.add(s.path, true);
    expect(entry?.save).toBe('JUEGO');
    expect((await s.lib.add(join(s.root, 'juego.nds')))?.id).toBe(entry?.id); // y la ROM, la misma
  },
);

test.runIf(process.platform === 'darwin')(
  'en macOS, «:» y «\\» son letras más de un nombre: se ofrece la partida que las lleva, y una nueva las conserva',
  async ({ onTestFinished }) => {
    const s = setup();
    onTestFinished(s.cleanup);
    const [old, other] = [join(s.root, 'Pokémon: Plata.nds'), join(s.root, 'Pokémon\\Oro.nds')];
    for (const rom of [old, other]) writeFileSync(rom, romWithCode('IPGS'));
    mkdirSync(join(s.root, 'saves'));
    writeFileSync(join(s.root, 'saves/Pokémon: Plata.sav'), 'partida');
    await s.lib.migrate();
    expect(await s.lib.add(old)).toBeNull(); // pregunta si es la suya
    expect((await s.lib.add(old, true))?.save).toBe('Pokémon: Plata');
    expect((await s.lib.add(other, true))?.save).toBe('Pokémon\\Oro');
  },
);

test('actualiza etiquetas antiguas sin perder ids, y rechaza juegos desconocidos en el selector', async ({ onTestFinished }) => {
  const s = setup();
  onTestFinished(s.cleanup);
  await s.lib.migrate(s.path);
  const [entry] = JSON.parse(readFileSync(s.file, 'utf8'));
  writeFileSync(s.file, JSON.stringify([{ ...entry, game: 'Pokémon SoulSilver', code: undefined }]));
  await s.lib.migrate();
  expect(JSON.parse(readFileSync(s.file, 'utf8'))[0]).toMatchObject({ id: entry.id, game: 'soul-silver', code: 'IPGS' });
  writeFileSync(s.path, romWithCode('ZZZZ'));
  await expect(s.lib.preview(s.path)).rejects.toThrow('Este juego no es compatible. Elige una ROM de la lista.');
});

/** Una ROM de GBA con ese código y nada más: su programa no es el de ninguna versión. */
function gbaRom(code: string): Uint8Array {
  const rom = new Uint8Array(0x200);
  rom.set(Buffer.from('POKEMON HACK' + code), 0xa0);
  rom[0xb2] = 0x96;
  return rom;
}

test.each([
  ['un hack que cambia el programa de un juego compatible', 'BPEE', 'es', /modificada de Pokémon Esmeralda/],
  ['un hack que cambia el programa de un juego compatible', 'BPEE', 'en', /modified version of Pokémon Emerald/],
  ['otro juego de una consola con un solo juego', 'AXVE', 'es', /Game Boy Advance.*solo.*Pokémon Esmeralda/],
  ['otro juego de una consola con un solo juego', 'AXVE', 'en', /only Game Boy Advance game.*Pokémon Emerald/],
] as const)('%s (%s, %s): el motivo lo dice', async (_, code, locale, why) => {
  const s = setup();
  onTestFinished(s.cleanup);
  const path = join(s.root, 'juego.gba');
  writeFileSync(path, gbaRom(code));
  const lib = desktopLibrary(
    s.root,
    async () => -1,
    () => locale,
    plugins,
  );
  await lib.migrate();
  await expect(lib.preview(path)).rejects.toThrow(why);
});
