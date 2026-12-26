// Comprueba en una ROM de Blanco o Negro el formato de los entrenadores (`a/0/9/2`) y de sus equipos (`a/0/9/3`).
// Uso: pnpm --filter @ss-link/tools exec tsx research/bw-trainers.ts <rom> [entrenador…]
import { openNarc, romFiles } from '@ss-link/system-nds';
import { speciesName } from '@ss-link/family-pokemon';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const [romPath, ...ids] = process.argv.slice(2).filter((a) => a !== '--');
const bytes = new Uint8Array(readFileSync(resolve(process.env.INIT_CWD ?? '.', romPath)));
const rom = { read: async (o: number, l: number) => bytes.slice(o, o + l) };
/** Lo que ocupa cada Pokémon según los dos bits del primer byte: 1, movimientos propios; 2, objeto. */
const SIZE = [8, 16, 10, 18];

async function main() {
  const files = await romFiles(rom);
  const [heads, teams] = await Promise.all(['a/0/9/2', 'a/0/9/3'].map(async (p) => (await openNarc(files.open(p)!))!));
  console.log(`${heads.count} entrenadores y ${teams.count} equipos`);
  const kinds = [0, 0, 0, 0];
  const rules: Record<number, number> = {};
  const wrong: string[] = [];
  const lengths = new Set<number>();
  const seconds = new Map<number, number>();
  for (let i = 0; i < heads.count; i++) {
    const [head, team] = [(await heads.file(i))!, (await teams.file(i))!];
    lengths.add(head.length);
    const [kind, count] = [head[0] & 3, head[3]];
    kinds[kind]++;
    rules[head[2]] = (rules[head[2]] ?? 0) + 1;
    // El archivo va relleno hasta un múltiplo de cuatro.
    const expected = SIZE[kind] * count;
    if (head[0] > 3 || (count && Math.abs(team.length - expected) >= 4)) wrong.push(`${i}: ${head[0]} · ${count} · ${team.length} bytes, no ${expected}`);
    const dv = new DataView(team.buffer, team.byteOffset, team.byteLength);
    const mons = Array.from({ length: count }, (_, n) => {
      const at = n * SIZE[kind];
      return { iv: team[at], flags: team[at + 1], level: dv.getUint16(at + 2, true), species: dv.getUint16(at + 4, true), form: dv.getUint16(at + 6, true) };
    });
    for (const m of mons) {
      if (!m.species || m.species > 649 || !m.level || m.level > 100) wrong.push(`${i}: especie ${m.species}, nivel ${m.level}`);
      seconds.set(m.flags, (seconds.get(m.flags) ?? 0) + 1);
    }
    if (ids.includes(String(i))) console.log(`${i}: clase ${head[1]}, ${Buffer.from(head).toString('hex')} · ${mons.map((m) => `${speciesName(m.species)} Nv. ${m.level} (${m.iv}, forma ${m.form})`).join(', ')}`);
  }
  console.log(`cabecera de ${[...lengths].join(', ')} bytes · por tipo ${kinds.join(', ')} · por combate ${JSON.stringify(rules)} · segundo byte ${JSON.stringify([...seconds])}`);
  console.log(wrong.length ? `No cuadran ${wrong.length}:\n${wrong.slice(0, 12).join('\n')}` : 'Cuadran todos');
}
void main();
