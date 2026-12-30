// PROTOTIPO (#544). La partida de la 3DS (azahar-save.ts, sin cambios) con el disco en Rust, y un cartucho de mentira que solo
// tiene título. Se compila aparte y se pasa en SS_JS; la carpeta, en SS_DATA.
import { native } from './globals';
import { AzaharSave } from '../../../../packages/adapters/libretro-desktop/src/azahar-save';

const dir = 'PROBE_DIR';
const rom = new Uint8Array(0x4200);
const view = new DataView(rom.buffer);
rom.set(native.utf8('NCSD'), 0x100);
view.setUint32(0x120, 0x20, true);
rom.set(native.utf8('NCCH'), 0x4100);
view.setBigUint64(0x4118, 0x0004000000055e00n, true);
native.mkdir(dir);
native.write(`${dir}/juego.3ds`, rom);
const zeros = '0'.repeat(32);
const main = `${dir}/Azahar/sdmc/Nintendo 3DS/${zeros}/${zeros}/title/00040000/00055e00/data/00000001/main`;
const read = () => (native.size(main) === undefined ? null : [...native.readAt(main, 0, 100)].join());

const save = new AzaharSave(dir);
save.start(`${dir}/juego.3ds`);
const placed = save.write(Uint8Array.of(1, 2, 3)) && read() === '1,2,3' && native.size(`${main.replace(/\/main$/, '')}.metadata`) === 16;
native.write(main, Uint8Array.of(7, 8, 9, 10)); // el juego guarda
for (let i = 0; i < 20; i++) save.advanced();
const early = [...save.read()!].join();
for (let i = 0; i < 60; i++) save.advanced();
const later = [...save.read()!].join();
new AzaharSave(dir).start(`${dir}/juego.3ds`); // otra ROM del mismo juego: la quita
native.log('PRUEBA PARTIDA 3DS ' + JSON.stringify({ colocada: placed, aMedias: early === '1,2,3', entregada: later === '7,8,9,10', vaciada: read() === null }));
Object.assign(globalThis, { __done: () => true, __open() {}, __message() {}, __stop() {} });
