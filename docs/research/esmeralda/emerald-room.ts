// Cuántos personajes propios puede tener el juego a la vez en cada mapa, para saber cuántos amigos caben (hay 16 huecos).
// Cuenta todos los del mapa que caen en la ventana en la que el juego los crea, sin mirar las marcas: es lo peor que puede pasar.
// Uso (desde tools/): npx tsx ../docs/research/esmeralda/emerald-room.ts <rom> <dónde nombra el código los mapas, en hexadecimal>
import { open, ROM } from './emerald-functions';

const [path, namedAt] = process.argv.slice(2);
const rom = open(path);
const u32 = (a: number) => rom.getUint32(a - ROM, true);
const isRom = (a: number) => a >= ROM && a < ROM + rom.byteLength;
const groups = u32(ROM + parseInt(namedAt, 16));
const COUNTS = [57, 5, 5, 6, 7, 8, 9, 7, 7, 14, 8, 17, 10, 23, 13, 15, 15, 2, 2, 2, 3, 1, 1, 1, 108, 61, 89, 2, 1, 13, 1, 1, 3, 1]; // mapas de cada grupo (pokeemerald, map_groups)
const rows: { map: string; max: number; total: number }[] = [];
for (const [g, count] of COUNTS.entries()) {
  for (let m = 0; m < count; m++) {
    const header = u32(u32(groups + g * 4) + m * 4);
    const [layout, events] = [u32(header), u32(header + 4)];
    if (!isRom(layout) || !isRom(events)) continue;
    const total = rom.getUint8(events - ROM);
    const list = u32(events + 4);
    const at = Array.from({ length: total }, (_, i) => ({ x: rom.getInt16(list - ROM + i * 24 + 4, true), y: rom.getInt16(list - ROM + i * 24 + 6, true) }));
    let max = 0;
    for (let y = 0; y < u32(layout + 4); y++) for (let x = 0; x < u32(layout); x++) {
      max = Math.max(max, at.filter((o) => o.x - x >= -9 && o.x - x <= 10 && o.y - y >= -7 && o.y - y <= 9).length);
    }
    rows.push({ map: `${g}.${m}`, max, total });
  }
}
const histogram = new Map<number, number>();
for (const r of rows) histogram.set(r.max, (histogram.get(r.max) ?? 0) + 1);
console.log(rows.length, 'mapas. Cuántos a la vez → en cuántos mapas:', [...histogram].sort((a, b) => a[0] - b[0]).map(([n, c]) => `${n}→${c}`).join(' '));
for (const k of [7, 3, 1]) console.log(`caben ${k} amigos siempre (con el jugador, 16):`, rows.filter((r) => r.max + 1 + k <= 16).length);
console.log('los más llenos:', rows.sort((a, b) => b.max - a.max).slice(0, 14).map((r) => `${r.map} (${r.max} de ${r.total})`).join(', '));
