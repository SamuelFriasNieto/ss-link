// Desensambla los guiones de Blanco y Negro (`a/0/5/7`) para leer la historia (issue #350). Los nombres de las órdenes y
// sus argumentos salen de `tools/scene_cmds.tsv` de github.com/Project-Holon/eidos, que se le pasa como archivo.
// Uso (desde la raíz): pnpm --filter @ss-link/tools exec tsx research/bw-scripts.ts <rom> <scene_cmds.tsv> <carpeta-salida>
// Escribe un .txt por archivo de guiones, con los mapas que lo usan, sus personajes y, al lado de cada entrenador, su tipo.
import { decodeMessages5 } from '@ss-link/family-pokemon';
import { openNarc, romFiles, type Narc } from '@ss-link/system-nds';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { itemName, speciesName } from '@ss-link/family-pokemon';

const from = process.env.INIT_CWD ?? process.cwd();
const [romPath, tablePath, out] = process.argv.slice(2).filter((a) => a !== '--').map((a) => resolve(from, a));
if (!out) throw new Error('Uso: bw-scripts.ts <rom> <scene_cmds.tsv> <carpeta-salida>');
const rom = new Uint8Array(readFileSync(romPath));
const commands = new Map<number, { name: string; args: string }>();
const moves = new Map<number, string>();
for (const line of readFileSync(tablePath, 'utf8').split(/\r?\n/)) {
  const [kind, n, name, args = ''] = line.split('\t');
  if (kind === 'c' && name) commands.set(Number(n), { name: name.replace(/^(SCRIPT_WORK_Cmd|SCRCMD_)/, ''), args: args.trim() });
  if (kind === 'm' && name) moves.set(Number(n), name);
}
/** Las que no vuelven: detrás no sigue el guion. */
const STOPS = new Set([2, 5, 27, 29, 30, 140, 342, 378]);
const CONDITIONS = ['<', '==', '>', '<=', '>=', '!='];

async function main() {
  const files = await romFiles({ read: async (o, l) => rom.slice(o, o + l) });
  const narc = async (path: string): Promise<Narc> => (await openNarc(files.open(path)!))!;
  const [scripts, zones, events, messages, trainers, parties] = await Promise.all(['a/0/5/7', 'a/0/1/2', 'a/1/2/5', 'a/0/0/2', 'a/0/9/2', 'a/0/9/3'].map(narc));
  const table = (await zones.file(0))!;
  const places = decodeMessages5((await messages.file(89))!)!;
  const names = decodeMessages5((await messages.file(190))!) ?? [];
  const classes = decodeMessages5((await messages.file(191))!) ?? [];
  const u16 = (b: Uint8Array, at: number) => b[at] | (b[at + 1] << 8);
  const i32 = (b: Uint8Array, at: number) => b[at] | (b[at + 1] << 8) | (b[at + 2] << 16) | (b[at + 3] << 24);
  const maps = Array.from({ length: table.length / 0x30 }, (_, map) => {
    const at = map * 0x30;
    return { map, scripts: u16(table, at + 6), init: u16(table, at + 8), events: u16(table, at + 0x16), place: places[table[at + 0x1a]] };
  });
  const team = async (n: number) => {
    const [head, party] = [await trainers.file(n), await parties.file(n)];
    if (!head || !party) return '?';
    const size = 8 + (head[0] & 1 ? 8 : 0) + (head[0] & 2 ? 2 : 0);
    return Array.from({ length: head[3] }, (_, i) => `${speciesName(u16(party, i * size + 4))} ${u16(party, i * size + 2)}`).join(', ');
  };
  const trainer = async (n: number) => `${classes[(await trainers.file(n))?.[1] ?? -1] ?? '?'} ${names[n] ?? '?'} [${await team(n)}]`;
  mkdirSync(out, { recursive: true });
  let bad = 0;
  const index: string[] = [];
  for (let f = 0; ; f++) {
    const file = await scripts.file(f);
    if (!file) break;
    const users = maps.filter((m) => m.scripts === f);
    const inits = maps.filter((m) => m.init === f);
    const lines: string[] = [`# archivo ${f}`, ...users.map((m) => `# guiones del mapa ${m.map} (${m.place})`), ...inits.map((m) => `# al entrar en el mapa ${m.map} (${m.place})`)];
    index.push(`${f}\t${users.map((m) => `${m.map} ${m.place}`).join('; ')}\t${inits.map((m) => `init ${m.map} ${m.place}`).join('; ')}`);
    const starts: number[] = [];
    let end = -1;
    for (let at = 0; at + 2 <= file.length; at += 4) {
      if (u16(file, at) === 0xfd13) { end = at; break; }
      if (at + 4 > file.length) break;
      starts.push(at + 4 + i32(file, at));
    }
    if (end < 0) {
      lines.push('(sin lista de guiones)', Buffer.from(file).toString('hex').replace(/(.{64})/g, '$1\n'));
      writeFileSync(join(out, `${f}.txt`), lines.join('\n'));
      continue;
    }
    for (const m of users) {
      const ev = await events.file(m.events);
      if (!ev || ev.length < 8) continue;
      const [signs, people, warps, triggers] = [ev[4], ev[5], ev[6], ev[7]];
      for (let i = 0; i < people; i++) {
        const at = 8 + signs * 0x14 + i * 0x24;
        const [id, model, , , flag, script, , sight] = Array.from({ length: 8 }, (_, k) => u16(ev, at + k * 2));
        lines.push(`# ${m.map} personaje ${id}: dibujo ${model}, marca ${flag}, guion ${script}, tipo ${u16(ev, at + 6)}, vista ${sight}, en ${u16(ev, at + 0x1c)},${u16(ev, at + 0x1e)}`);
      }
      for (let i = 0; i < triggers; i++) {
        const at = 8 + signs * 0x14 + people * 0x24 + warps * 0x14 + i * 0x16;
        if (at + 0x16 <= ev.length) lines.push(`# ${m.map} casilla: guion ${u16(ev, at)}, si V${u16(ev, at + 4)} (0x${u16(ev, at + 4).toString(16)}) == ${u16(ev, at + 2)}, ${Array.from({ length: 8 }, (_, k) => u16(ev, at + 6 + k * 2)).join(',')}`);
      }
    }
    const code = new Map<number, string>();
    const labels = new Map<number, string[]>();
    const queue: number[] = [];
    const label = (at: number, name: string) => {
      const list = labels.get(at) ?? [];
      if (!list.includes(name)) list.push(name);
      labels.set(at, list);
      queue.push(at);
    };
    starts.forEach((s, i) => label(s, `guion ${i + 1}`));
    while (queue.length) {
      let at = queue.pop()!;
      while (!code.has(at)) {
        const op = at >= 0 && at + 2 <= file.length ? u16(file, at) : -1;
        const cmd = commands.get(op);
        if (!cmd || (cmd.name === '-' )) { code.set(at, `!! orden desconocida ${op}`); bad++; break; }
        let p = at + 2;
        const args: string[] = [];
        const raw: number[] = [];
        for (const kind of cmd.args) {
          if (kind === 'b') { args.push(String(file[p])); raw.push(file[p]); p += 1; }
          else if (kind === 'w') { raw.push(i32(file, p)); args.push(String(i32(file, p))); p += 4; }
          else {
            const v = u16(file, p); raw.push(v); p += 2;
            args.push(kind === 'p' || (kind === 'v' && v >= 0x4000) ? `V${v.toString(16)}` : String(v));
          }
        }
        if (p > file.length) { code.set(at, '!! se sale del archivo'); bad++; break; }
        let note = '';
        if (op === 4 || op === 30) { const to = p + raw[0]; label(to, `@${to}`); args[0] = `@${to}`; }
        if (op === 31 || op === 32) { const to = p + raw[1]; label(to, `@${to}`); args[0] = CONDITIONS[raw[0]] ?? (raw[0] === 255 ? 'si' : `?${raw[0]}`); args[1] = `@${to}`; }
        if (op === 100) { args[1] = `mov@${p + raw[1]}`; }
        if ([133, 134, 148, 149, 150, 151, 139].includes(op)) note = (await Promise.all(raw.slice(op === 134 ? 1 : 0, op === 133 || op === 134 ? 3 : 1).filter((v) => v > 0 && v < 0x4000).map(trainer))).join(' + ');
        if ([181, 183, 184].includes(op) && raw[0] < 0x4000) note = itemName(raw[0], 5) ?? '';
        if (op === 42 && raw[0] === 0x8000 && raw[1] < 0x4000) note = `¿objeto? ${itemName(raw[1], 5) ?? ''}`;
        if (op >= 190 && op <= 196) note = raw[0] < maps.length ? `mapa ${raw[0]} ${maps[raw[0]].place}` : '';
        code.set(at, `${cmd.name} ${args.join(' ')}${note ? `   ; ${note}` : ''}`);
        if (STOPS.has(op)) break;
        at = p;
      }
    }
    for (const at of [...code.keys()].sort((a, b) => a - b)) {
      if (labels.has(at)) lines.push(`\n${labels.get(at)!.join(', ')}:`);
      lines.push(`  ${String(at).padStart(5)}  ${code.get(at)}`);
    }
    writeFileSync(join(out, `${f}.txt`), lines.join('\n') + '\n');
  }
  writeFileSync(join(out, 'index.tsv'), index.join('\n'));
  const all: string[] = [];
  for (let n = 0; ; n++) { if (!(await trainers.file(n))) break; all.push(`${n}\t${await trainer(n)}`); }
  writeFileSync(join(out, 'trainers.tsv'), all.join('\n'));
  console.log(`órdenes sin leer: ${bad}; mapas ${maps.length}; entrenadores ${all.length}`);
}
main().catch((e) => { console.error(e); process.exitCode = 1; });
