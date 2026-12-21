// Cuenta cada huella del motor HG/SS en el código de varias ROMs: el principal (ARM9) y cada trozo (overlay), ya
// descomprimidos. Investigación del issue #182; no es parte de la app. Las huellas se sacan del propio código del motor,
// así que la lista es siempre la de la rama en la que se ejecute.
// Uso (desde la raíz): pnpm --filter @ss-link/tools exec tsx ../docs/research/huellas-sinnoh/scan.ts <rom>...
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { MemoryView } from '@ss-link/core';
import { CodeFinder, fingerprint, openArm9, openOverlay, type Overlay } from '@ss-link/system-nds';
import { findBattleCode, findWildCode } from '../../../packages/engines/pokemon-hgss/src/duo-battle/functions';
import { findGameCode } from '../../../packages/engines/pokemon-hgss/src/overworld/game-code';
import { findFollowerCode } from '../../../packages/engines/pokemon-hgss/src/overworld/follower-code';

const ROOT = resolve(__dirname, '..', '..', '..');
const SRC = join(ROOT, 'packages', 'engines', 'pokemon-hgss', 'src');

interface Print {
  file: string;
  name: string;
  text: string;
}

/** Todas las cadenas de instrucciones del motor: `'b570 b082 ….'`, también las partidas en varias líneas con `+`. */
function enginePrints(): Print[] {
  const files = readdirSync(SRC, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts') && !f.includes('test'));
  const prints: Print[] = [];
  for (const file of files) {
    const source = readFileSync(join(SRC, file), 'utf8').replace(/ ?'\s*\+\s*'/g, ' ');
    const literal = /'((?:[0-9a-f]{4}|\.{4})(?: (?:[0-9a-f]{4}|\.{4}))+) ?'/g;
    let anon = 0;
    for (let m = literal.exec(source); m; m = literal.exec(source)) {
      const before = source.slice(0, m.index);
      let name = /const (\w+) = only\(\s*$/.exec(before)?.[1] ?? /(\w+)\s*[:=]\s*(?:fingerprint\(\s*)?$/.exec(before)?.[1] ?? '?';
      if (name === 'print' || name === '?') {
        const key = [...before.matchAll(/(\w+):\s*\{/g)].at(-1)?.[1];
        const last = [...before.matchAll(/(?:const|export const) (\w+)/g)].at(-1)?.[1];
        name = key && key !== 'sites' && before.lastIndexOf(`${key}:`) > before.lastIndexOf('const ') ? key : `${last ?? ''}#${++anon}`;
      }
      prints.push({ file: file.replace(/\\/g, '/'), name, text: m[1]! });
    }
  }
  return prints;
}

const rom = (path: string) => {
  const bytes = new Uint8Array(readFileSync(path));
  return { bytes, reader: { read: async (offset: number, length: number) => bytes.slice(offset, offset + length) } };
};

const overlayIds = (bytes: Uint8Array): number[] => {
  const dv = new DataView(bytes.buffer, bytes.byteOffset);
  const [at, size] = [dv.getUint32(0x50, true), dv.getUint32(0x54, true)];
  return Array.from({ length: size / 32 }, (_, i) => dv.getUint32(at + i * 32, true));
};

const view = (o: Overlay, name: string) => new MemoryView({ name, base: o.base, size: o.code.length }, o.code);
const hex = (n: number) => `0x${n.toString(16).toUpperCase().padStart(8, '0')}`;

async function scan(path: string, prints: Print[]) {
  const { bytes, reader } = rom(path);
  const code = new TextDecoder().decode(bytes.subarray(0x0c, 0x10));
  const arm9 = (await openArm9(reader))!;
  const parts: [string, Overlay][] = [['arm9', arm9]];
  for (const id of overlayIds(bytes)) {
    const o = await openOverlay(reader, id);
    if (o) parts.push([`ov${id}`, o]);
  }
  const finders = parts.map(([name, o]) => [name, new CodeFinder(view(o, name)), o] as const);
  console.log(`\n## ${code} rev ${bytes[0x1e]} (${relative(process.cwd(), path)})`);
  console.log(`arm9 ${hex(arm9.base)}–${hex(arm9.base + arm9.code.length)}, ${parts.length - 1} trozos`);
  const counts: Record<string, string> = {};
  for (const p of prints) {
    const print = fingerprint(p.text);
    const hits: string[] = [];
    for (const [name, , o] of finders) {
      const halves = new Uint16Array(o.code.buffer, o.code.byteOffset, o.code.byteLength >> 1);
      let n = 0;
      let at = 0;
      const first = print.findIndex((h) => h !== null);
      for (let i = halves.indexOf(print[first]!, first); i >= 0; i = halves.indexOf(print[first]!, i + 1)) {
        const s = i - first;
        if (s + print.length <= halves.length && print.every((h, k) => h === null || h === halves[s + k])) {
          n++;
          at = s;
        }
      }
      if (n > 0) hits.push(n === 1 ? `${name}@${hex(o.base + at * 2)}` : `${name}×${n}`);
    }
    counts[`${p.file} ${p.name}`] = hits.join(' ') || '—';
    console.log(`${p.file.padEnd(28)} ${p.name.padEnd(18)} ${counts[`${p.file} ${p.name}`]}`);
  }
  const main = view(arm9, 'arm9');
  const battle = findBattleCode(main);
  console.log(`findBattleCode(arm9): ${'missing' in battle ? `faltan ${battle.missing.join(', ')}` : 'todas'}`);
  console.log(`findWildCode(arm9): ${findWildCode(main) ? 'sí' : 'no'}`);
  console.log(`findGameCode(arm9): ${findGameCode(main) ? 'sí' : 'no'}`);
  console.log(`findFollowerCode(arm9): ${findFollowerCode(main) ? 'sí' : 'no'}`);
  return counts;
}

/**
 * Las huellas que no aparecen en Platino, con lo que las investigaciones (#176, #178, #179) dicen que cambia: con el
 * valor de Platino («pt») y con un comodín en su lugar («….»), para ver si una sola vale para los tres juegos.
 */
const CHANGES: [file: string, name: string, from: string, to: string][] = [
  ['overworld/interaction.ts', 'FACE', '6c28', '6be8'],
  ['overworld/surf-mount.ts', 'PRINT', '2104', '210f'],
  ['duo-battle/catch.ts', 'getPokemon', '2821', '2820'],
  ['duo-battle/functions.ts', 'loadTrainers', '211b', '211a'],
  ['duo-battle/functions.ts', 'copyParty', '22b6', '22b2'],
  ['duo-battle/functions.ts', 'newSetup', '2175 0089 1c06 .... .... 2275', '2172 0089 1c06 .... .... 2272'],
  ['duo-battle/functions.ts', 'sendData', '2800 d102', '2800 d106'],
  ['duo-battle/functions.ts', 'sendHuge', '2800 d102', '2800 d106'],
];

function variants(prints: Print[]): Print[] {
  return CHANGES.flatMap(([file, name, from, to]) => {
    const p = prints.find((x) => x.file === file && x.name === name)!;
    const wild = from.split(' ').map((h, i) => (h === to.split(' ')[i] ? h : '....')).join(' ');
    return [
      { file: 'variante pt', name, text: p.text.replace(from, to) },
      { file: 'variante ….', name, text: p.text.replace(from, wild) },
    ];
  });
}

async function main() {
  const from = process.env.INIT_CWD ?? process.cwd();
  const paths = process.argv.slice(2).filter((a) => a !== '--').map((a) => resolve(from, a));
  const prints = [...enginePrints(), ...variants(enginePrints())];
  console.log(`${enginePrints().length} huellas del motor y ${prints.length - enginePrints().length} variantes`);
  for (const path of paths) await scan(path, prints);
}

void main();
