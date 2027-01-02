// Escribe en texto los guiones de Pokémon Rubí Omega o Zafiro Alfa (programas de Pawn) para investigar la historia (#632). Es el de X e Y
// (rama research/issue-452) con los archivos de estos juegos.
// Uso: pnpm exec tsx ../docs/research/oras-scripts.ts <rom> <carpeta-salida>   (desde tools/)
// Lo que escribe lleva textos del juego: la carpeta, fuera del repositorio. Los `.res` son un resumen; ante la duda, manda el `.txt`.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { decodeMessages6 } from '../../packages/families/pokemon/src/index';
import { romFile } from '../../apps/desktop/src/engine/rom-file';
import { archives } from '../../packages/engines/pokemon-gen6/src/oras';
import { mapCharacters, openMapFile } from '../../packages/engines/pokemon-gen6/src/map-file';
import { romStore } from '../../packages/engines/pokemon-gen6/src/rom-files';
import { openScript, type Script } from '../../packages/engines/pokemon-gen6/src/script';

const COMMON = 'a/0/2/9';
const SPANISH = archives.messages[7]!;

// Las órdenes de Pawn 4, en su orden; las que empiezan por P llevan su dato en los 16 bits altos.
const PLAIN = `NONE LOAD.pri LOAD.alt LOAD.S.pri LOAD.S.alt LREF.pri LREF.alt LREF.S.pri LREF.S.alt LOAD.I LODB.I CONST.pri CONST.alt ADDR.pri ADDR.alt
STOR.pri STOR.alt STOR.S.pri STOR.S.alt SREF.pri SREF.alt SREF.S.pri SREF.S.alt STOR.I STRB.I LIDX LIDX.B IDXADDR IDXADDR.B ALIGN.pri ALIGN.alt
LCTRL SCTRL MOVE.pri MOVE.alt XCHG PUSH.pri PUSH.alt PUSH.R PUSH.C PUSH PUSH.S POP.pri POP.alt STACK HEAP PROC RET RETN CALL CALL.pri JUMP JREL
JZER JNZ JEQ JNEQ JLESS JLEQ JGRTR JGEQ JSLESS JSLEQ JSGRTR JSGEQ SHL SHR SSHR SHL.C.pri SHL.C.alt SHR.C.pri SHR.C.alt SMUL SDIV SDIV.alt
UMUL UDIV UDIV.alt ADD SUB SUB.alt AND OR XOR NOT NEG INVERT ADD.C SMUL.C ZERO.pri ZERO.alt ZERO ZERO.S SIGN.pri SIGN.alt EQ NEQ LESS LEQ GRTR
GEQ SLESS SLEQ SGRTR SGEQ EQ.C.pri EQ.C.alt INC.pri INC.alt INC INC.S INC.I DEC.pri DEC.alt DEC DEC.S DEC.I MOVS CMPS FILL HALT BOUNDS
SYSREQ.pri SYSREQ.C FILE LINE SYMBOL SRANGE JUMP.pri SWITCH CASETBL SWAP.pri SWAP.alt PUSH.ADR NOP SYSREQ.N SYMTAG BREAK PUSH2.C PUSH2 PUSH2.S
PUSH2.ADR PUSH3.C PUSH3 PUSH3.S PUSH3.ADR PUSH4.C PUSH4 PUSH4.S PUSH4.ADR PUSH5.C PUSH5 PUSH5.S PUSH5.ADR LOAD.BOTH LOAD.S.BOTH CONST CONST.S
ICALL IRETN ISWITCH ICASETBL`.split(/\s+/);
const PACKED = `LOAD.pri LOAD.alt LOAD.S.pri LOAD.S.alt LREF.pri LREF.alt LREF.S.pri LREF.S.alt LODB.I CONST.pri CONST.alt ADDR.pri ADDR.alt STOR.pri
STOR.alt STOR.S.pri STOR.S.alt SREF.pri SREF.alt SREF.S.pri SREF.S.alt STRB.I LIDX.B IDXADDR.B ALIGN.pri ALIGN.alt PUSH.C PUSH PUSH.S STACK HEAP
SHL.C.pri SHL.C.alt SHR.C.pri SHR.C.alt ADD.C SMUL.C ZERO ZERO.S EQ.C.pri EQ.C.alt INC INC.S DEC DEC.S MOVS CMPS FILL HALT BOUNDS PUSH.ADR`.split(/\s+/);
const FIRST_PACKED = 162;
const ARITY: Record<string, number> = { 'SYSREQ.N': 2, 'LOAD.BOTH': 2, 'LOAD.S.BOTH': 2, CONST: 2, 'CONST.S': 2 };
for (const name of `LOAD.pri LOAD.alt LOAD.S.pri LOAD.S.alt LREF.pri LREF.alt LREF.S.pri LREF.S.alt LODB.I CONST.pri CONST.alt ADDR.pri ADDR.alt STOR.pri STOR.alt
STOR.S.pri STOR.S.alt SREF.pri SREF.alt SREF.S.pri SREF.S.alt STRB.I LIDX.B IDXADDR.B ALIGN.pri ALIGN.alt LCTRL SCTRL PUSH.R PUSH.C PUSH PUSH.S STACK HEAP CALL JUMP
JREL JZER JNZ JEQ JNEQ JLESS JLEQ JGRTR JGEQ JSLESS JSLEQ JSGRTR JSGEQ SHL.C.pri SHL.C.alt SHR.C.pri SHR.C.alt ADD.C SMUL.C ZERO ZERO.S EQ.C.pri EQ.C.alt INC INC.S DEC
DEC.S MOVS CMPS FILL HALT BOUNDS SYSREQ.C SWITCH PUSH.ADR`.split(/\s+/))
  ARITY[name] = 1;
for (const n of [2, 3, 4, 5]) for (const k of ['.C', '', '.S', '.ADR']) ARITY[`PUSH${n}${k}`] = n;

/** Lo reconocido por lo que hace; las demás salen con su número. */
export const NAMES: Record<number, string> = {
  2769510366: 'giveItem',
  323040406: 'setFlag',
  2899033047: 'clearFlag',
  322808426: 'getFlag',
  3949628590: 'gameVersion',
  1245588118: 'gameVersion',
  0x8e50f765: 'getWork',
  0x8e55f629: 'setWork',
  0xb144ec1: 'battle',
  0x4a2fa0e8: 'battleResult',
  0x6bbcaed: 'hasBadge',
  0xfcd826bb: 'badge',
  0xa47113b1: 'badge2',
  0x8d631ffe: 'addItem',
  0xbf3bffdd: 'hasItem',
  0x59008363: 'playerLook',
  0x21d6ffb6: 'warp',
  0x590f52ee: 'nop',
};
const used = new Map<number, number>();
const BIN: Record<string, string> = {
  ADD: '+',
  SUB: '-',
  SMUL: '*',
  AND: '&',
  OR: '|',
  XOR: '^',
  EQ: '==',
  NEQ: '!=',
  SLESS: '<',
  SLEQ: '<=',
  SGRTR: '>',
  SGEQ: '>=',
  LESS: '<u',
  LEQ: '<=u',
  GRTR: '>u',
  GEQ: '>=u',
  SHL: '<<',
  SHR: '>>',
};
const JUMPS: Record<string, string> = {
  JEQ: '==',
  JNEQ: '!=',
  JSLESS: '<',
  JSLEQ: '<=',
  JSGRTR: '>',
  JSGEQ: '>=',
  JLESS: '<u',
  JLEQ: '<=u',
  JGRTR: '>u',
  JGEQ: '>=u',
};

export function listing(script: Script, natives: number[]): { text: string; bad: number } {
  const { code, data, entry } = script;
  let bad = 0;
  interface Op {
    at: number;
    name: string;
    args: number[];
  }
  const ops: Op[] = [];
  for (let at = 0; at < code.length;) {
    const cell = code[at],
      low = cell & 0xffff;
    if (low >= FIRST_PACKED && PACKED[low - FIRST_PACKED]) {
      ops.push({ at, name: PACKED[low - FIRST_PACKED], args: [cell >> 16] });
      at++;
      continue;
    }
    const name = PLAIN[cell];
    if (!name) {
      bad++;
      ops.push({ at, name: `?${cell}`, args: [] });
      at++;
      continue;
    }
    const n = name === 'CASETBL' ? 2 + code[at + 1] * 2 : (ARITY[name] ?? 0);
    ops.push({ at, name, args: [...code.subarray(at + 1, at + 1 + n)] });
    at += 1 + n;
  }
  const isJump = (n: string) => n === 'JUMP' || n === 'JZER' || n === 'JNZ' || n in JUMPS;
  const to = (o: Op) => o.at + (o.args[0] >> 2);
  const labels = new Set<number>();
  for (const o of ops) {
    if (isJump(o.name)) labels.add(to(o));
    if (o.name === 'CASETBL') {
      labels.add(o.at + 1 + (o.args[1] >> 2));
      for (let i = 0; i < o.args[0]; i++) labels.add(o.at + 3 + i * 2 + (o.args[3 + i * 2] >> 2));
    }
  }
  const out: string[] = [];
  let pri = '?',
    alt = '?',
    stack: string[] = [],
    pending = false;
  const local = (v: number) => (v >= 12 ? `p${(v >> 2) - 3}` : `v${-v >> 2}`);
  const glob = (v: number) => `g${v >> 2}`;
  const say = (s: string) => out.push(`    ${s}`);
  const flushCall = () => {
    if (pending) {
      say(pri);
      pending = false;
    }
  };
  const setPri = (s: string) => {
    flushCall();
    pri = s;
  };
  for (const o of ops) {
    const a = o.args;
    if (labels.has(o.at)) {
      flushCall();
      if (stack.length) say(`// pila: ${stack.join(', ')}`);
      stack = [];
      out.push(`  @${o.at}:`);
    }
    const base = o.name;
    if (base === 'PROC') {
      flushCall();
      stack = [];
      out.push(`\nfn ${o.at}${o.at === entry ? ' (entrada)' : ''}`);
      continue;
    }
    if (/^PUSH\d?(\.C|\.S|\.ADR)?$/.test(base) && !base.startsWith('PUSH.R')) {
      const kind = base.replace(/^PUSH\d?/, '');
      for (const v of a) stack.push(kind === '.C' ? String(v) : kind === '.S' ? local(v) : kind === '.ADR' ? `&${local(v)}` : glob(v));
      continue;
    }
    switch (base) {
      case 'PUSH.pri':
        stack.push(pri);
        pending = false;
        break;
      case 'PUSH.alt':
        stack.push(alt);
        break;
      case 'POP.pri':
        pri = stack.pop() ?? 'pila';
        break;
      case 'POP.alt':
        alt = stack.pop() ?? 'pila';
        break;
      case 'CONST.pri':
        setPri(String(a[0]));
        break;
      case 'CONST.alt':
        alt = String(a[0]);
        break;
      case 'ZERO.pri':
        setPri('0');
        break;
      case 'ZERO.alt':
        alt = '0';
        break;
      case 'LOAD.pri':
        setPri(glob(a[0]));
        break;
      case 'LOAD.alt':
        alt = glob(a[0]);
        break;
      case 'LOAD.S.pri':
        setPri(local(a[0]));
        break;
      case 'LOAD.S.alt':
        alt = local(a[0]);
        break;
      case 'LREF.S.pri':
        setPri(`*${local(a[0])}`);
        break;
      case 'ADDR.pri':
        setPri(`&${local(a[0])}`);
        break;
      case 'ADDR.alt':
        alt = `&${local(a[0])}`;
        break;
      case 'STOR.pri':
        pending = false;
        say(`${glob(a[0])} = ${pri}`);
        break;
      case 'STOR.S.pri':
        pending = false;
        say(`${local(a[0])} = ${pri}`);
        break;
      case 'SREF.S.pri':
        pending = false;
        say(`*${local(a[0])} = ${pri}`);
        break;
      case 'STOR.I':
        pending = false;
        say(`[${alt}] = ${pri}`);
        break;
      case 'LOAD.I':
        pri = `[${pri}]`;
        pending = false;
        break;
      case 'LIDX':
        pri = `${alt}[${pri}]`;
        pending = false;
        break;
      case 'IDXADDR':
        pri = `&${alt}[${pri}]`;
        break;
      case 'ZERO':
        say(`${glob(a[0])} = 0`);
        break;
      case 'ZERO.S':
        say(`${local(a[0])} = 0`);
        break;
      case 'CONST':
        say(`${glob(a[0])} = ${a[1]}`);
        break;
      case 'CONST.S':
        say(`${local(a[0])} = ${a[1]}`);
        break;
      case 'LOAD.S.BOTH':
        setPri(local(a[0]));
        alt = local(a[1]);
        break;
      case 'LOAD.BOTH':
        setPri(glob(a[0]));
        alt = glob(a[1]);
        break;
      case 'MOVE.pri':
        setPri(alt);
        break;
      case 'MOVE.alt':
        alt = pri;
        break;
      case 'XCHG':
        [pri, alt] = [alt, pri];
        break;
      case 'NOT':
        pri = `!${pri}`;
        break;
      case 'NEG':
        pri = `-${pri}`;
        break;
      case 'ADD.C':
        pri = `(${pri} + ${a[0]})`;
        break;
      case 'SMUL.C':
        pri = `(${pri} * ${a[0]})`;
        break;
      case 'EQ.C.pri':
        pri = `(${pri} == ${a[0]})`;
        break;
      case 'EQ.C.alt':
        pri = `(${alt} == ${a[0]})`;
        break;
      case 'INC.S':
        say(`${local(a[0])}++`);
        break;
      case 'INC':
        say(`${glob(a[0])}++`);
        break;
      case 'STACK':
        if (a[0] > 0) stack = [];
        break;
      case 'NOP':
      case 'BREAK':
      case 'BOUNDS':
        break;
      case 'SYSREQ.N': {
        flushCall();
        const n = a[1] >> 2;
        const args = stack.splice(Math.max(0, stack.length - n)).reverse();
        const id = natives[a[0]];
        used.set(id, (used.get(id) ?? 0) + 1);
        pri = `${NAMES[id] ?? `n_${(id ?? 0).toString(16)}`}(${args.join(', ')})`;
        pending = true;
        break;
      }
      case 'CALL': {
        flushCall();
        const n = Number(stack.pop() ?? 0) >> 2;
        pri = `fn${to(o)}(${stack
          .splice(Math.max(0, stack.length - n))
          .reverse()
          .join(', ')})`;
        pending = true;
        break;
      }
      case 'RETN':
      case 'RET':
        pending = false;
        say(`return ${pri}`);
        pri = '?';
        break;
      case 'JUMP':
        flushCall();
        say(`goto @${to(o)}`);
        break;
      case 'JZER':
        pending = false;
        say(`if !(${pri}) goto @${to(o)}`);
        break;
      case 'JNZ':
        pending = false;
        say(`if (${pri}) goto @${to(o)}`);
        break;
      case 'SWITCH':
        pending = false;
        say(`switch (${pri})`);
        break;
      case 'CASETBL':
        say(
          `casos: ${Array.from({ length: a[0] }, (_, i) => `${a[2 + i * 2]}→@${o.at + 3 + i * 2 + (a[3 + i * 2] >> 2)}`).join(' ')} si no→@${o.at + 1 + (a[1] >> 2)}`,
        );
        break;
      default:
        if (base in BIN) pri = `(${alt} ${BIN[base]} ${pri})`;
        else if (base in JUMPS) {
          pending = false;
          say(`if (${pri} ${JUMPS[base]} ${alt}) goto @${to(o)}`);
        } else say(`${base} ${a.join(' ')}`);
    }
  }
  flushCall();
  out.push(`\ndatos: ${[...data].map((v, i) => `${i}:${v}`).join(' ')}`);
  return { text: out.join('\n') + '\n', bad };
}

/** Quita los saltos que no se saltan nada, lo que no se alcanza y las etiquetas que nadie usa. */
function simplify(lines: string[]): string[] {
  const label = (l: string | undefined) => /^@(\d+):$/.exec(l ?? '')?.[1];
  for (let before = ''; before !== lines.join('\n');) {
    before = lines.join('\n');
    const next = new Map<string, string>();
    lines.forEach((l, i) => {
      let j = i;
      while (label(lines[j])) j++;
      const to = /^goto @(\d+)$/.exec(lines[j] ?? '')?.[1];
      if (label(l) && to && to !== label(l)) next.set(label(l)!, to);
    });
    lines = lines.map((l) => (label(l) ? l : l.replace(/@(\d+)/g, (all, n: string) => `@${next.get(n) ?? n}`)));
    lines = lines.map((l) => {
      const all = /^casos:/.test(l) ? [...l.matchAll(/@(\d+)/g)].map((m) => m[1]) : [];
      return all.length && all.every((x) => x === all[0]) ? `goto @${all[0]}` : l;
    });
    lines = lines.filter((l, i) => !(i > 0 && /^(goto|return)/.test(lines[i - 1]) && !label(l) && !/^casos/.test(l)));
    lines = lines.filter((l, i) => {
      const to = /^(?:if .*)?goto @(\d+)$/.exec(l)?.[1];
      for (let j = i + 1; to && label(lines[j]); j++) if (label(lines[j]) === to) return false;
      return true;
    });
    const used = new Set(lines.flatMap((l) => (label(l) ? [] : [...l.matchAll(/@(\d+)/g)].map((m) => m[1]))));
    lines = lines.filter((l) => !label(l) || used.has(label(l)!));
    lines = lines.filter((l, i) => !(/^switch/.test(l) && !lines.slice(i).some((x) => /^casos/.test(x))));
  }
  return lines;
}

/** Solo lo que toca la partida (combates, marcas, variables, objetos, medallas y a qué mapa se va), con sus saltos. */
export function summary(text: string): string {
  const [head, ...fns] = text.split('\nfn ');
  const wraps = new Map<string, string>();
  for (const f of fns) {
    const start = f.split(/\s/)[0];
    const lines = f
      .split('\n')
      .slice(1)
      .filter((l) => l.trim());
    if (lines.length < 6 && /battle\(0, p0/.test(f)) wraps.set(start, 'BATTLE');
    else if (lines.length < 6 && /battle\(p0/.test(f)) wraps.set(start, 'PAIR');
    else if (lines.length < 6 && /setFlag\(\(p0 \+ 1740\)\)/.test(f)) wraps.set(start, 'BEAT');
    else if (/giveItem\(p0/.test(f)) wraps.set(start, 'GIVE');
    else if (lines.length < 9 && /battleResult/.test(f)) wraps.set(start, 'result');
    else if (lines.length < 6 && /warp\(p0/.test(f)) wraps.set(start, 'WARP');
  }
  const named = (l: string) => l.replace(/fn(\d+)\(/g, (all, n: string) => (wraps.has(n) ? `${wraps.get(n)}(` : all));
  const KEEP = /BATTLE|PAIR|addItem|BEAT|GIVE|WARP|setFlag|clearFlag|setWork|badge\(|giveItem|warp\(/;
  const bodies = fns.map((f) => ({ start: f.split(/\s/)[0], lines: f.split('\ndatos:')[0].split('\n').map(named) }));
  const matter = new Set(bodies.filter((b) => !wraps.has(b.start) && b.lines.some((l) => KEEP.test(l))).map((b) => b.start));
  for (let grown = true; grown;) {
    grown = false;
    for (const b of bodies)
      if (!matter.has(b.start) && !wraps.has(b.start) && b.lines.slice(1).some((l) => [...l.matchAll(/fn(\d+)\(/g)].some((m) => matter.has(m[1])))) {
        matter.add(b.start);
        grown = true;
      }
  }
  const line = (l: string) =>
    KEEP.test(l) ||
    /^\s+(if|switch|casos|goto|@|return)/.test(l) ||
    /= .*(getWork|getFlag|hasBadge|hasItem|playerLook|result|gameVersion|battleResult)/.test(l) ||
    [...l.matchAll(/fn(\d+)\(/g)].some((m) => matter.has(m[1]));
  const out = bodies
    .filter((b) => matter.has(b.start))
    .map(
      (b) =>
        `fn ${b.lines[0]}\n${simplify(
          b.lines
            .slice(1)
            .filter(line)
            .map((l) => l.trim()),
        )
          .map((l) => (l.startsWith('@') ? `  ${l}` : `    ${l}`))
          .join('\n')}`,
    );
  return `${head.trim()}\n\n${out.join('\n\n')}\n`;
}

export function nativesOf(file: Uint8Array): number[] {
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  const [from, end] = [view.getUint32(0x24, true), view.getUint32(0x28, true)];
  return Array.from({ length: (end - from) >> 3 }, (_, i) => view.getUint32(from + i * 8 + 4, true));
}

async function main() {
  const [rom, out] = process.argv.slice(2);
  if (!rom || !out) throw new Error('Uso: pnpm exec tsx ../docs/research/oras-scripts.ts <rom> <carpeta-salida, fuera del repositorio>');
  mkdirSync(join(out, 'textos'), { recursive: true });
  const store = romStore(romFile(rom));
  const texts: (string[] | null)[] = [];
  for (let i = 0; ; i++) {
    const file = await store.file(SPANISH, i).catch(() => null);
    if (!file) break;
    const list = decodeMessages6(file);
    texts.push(list);
    if (list) writeFileSync(join(out, 'textos', `${i}.txt`), list.map((t, n) => `${n}\t${t}`).join('\n'));
  }
  const table = (await store.file(archives.maps.archive, archives.maps.table))!;
  const dv = new DataView(table.buffer, table.byteOffset, table.length);
  const place = (m: number) =>
    texts[archives.texts.place.file]?.[dv.getUint16(m * archives.maps.size + archives.maps.place, true) & archives.maps.placeMask] ?? '';
  let bad = 0;
  /** Por variable y por marca: quién la mira y quién la cambia. */
  const uses: string[] = [];
  const note = (name: string, title: string, text: string) => {
    for (const [, id, value, script] of [...title.matchAll(/(?:guion (\d+) si V(\d+)==(\d+))/g)].map(([a, g, v, n]) => [a, v, n, g]))
      uses.push(`V${id}\t${name}\tsalta el guion ${script} si vale ${value}`);
    for (const [, id, value] of text.matchAll(/setWork\((\d+), ([^)]*)\)/g)) uses.push(`V${id}\t${name}\tse pone a ${value}`);
    for (const [, id] of text.matchAll(/getWork\((\d+)\)/g)) uses.push(`V${id}\t${name}\tse mira`);
    for (const [, what, id] of text.matchAll(/(set|clear|get)Flag\((\d+)\)/g))
      uses.push(`F${id}\t${name}\t${{ set: 'se pone', clear: 'se quita', get: 'se mira' }[what]}`);
    for (const [, model, id] of title.matchAll(/modelo (\d+) guion \d+ marca (\d+)/g))
      if (id !== '0') uses.push(`F${id}\t${name}\tesconde a un personaje (modelo ${model})`);
    for (const [, call] of text.matchAll(/(n_\w+\([^)]*\b(?:16[4-9]\d\d|17[0-3]\d\d)\b[^)]*\))/g)) uses.push(`?\t${name}\t${call}`);
  };
  const write = (name: string, title: string, bytes: Uint8Array) => {
    const script = openScript(bytes);
    if (!script) {
      console.log(`${name}: no es un guion`);
      return;
    }
    const d = script.data;
    const scenes: string[] = [];
    for (let i = 0; i + 2 < d.length; i++)
      if (d[i] > 0 && d[i] < 100 && d[i + 1] >= 16384 && d[i + 1] < 17408 && d[i + 2] >= 0 && d[i + 2] < 10000) {
        scenes.push(`// escena guion ${d[i]} si V${d[i + 1]}==${d[i + 2]}`);
        i += 2;
      }
    if (scenes.length) title += '\n' + scenes.join('\n');
    const l = listing(script, nativesOf(bytes));
    bad += l.bad;
    writeFileSync(join(out, `${name}.txt`), `${title}\n${l.text}`);
    note(name, title, l.text);
    writeFileSync(join(out, `${name}.res`), summary(`${title}\n${l.text}`));
  };
  for (let m = 0; m < archives.maps.count; m++) {
    const map = openMapFile((await store.file(archives.maps.archive, m))!);
    if (!map) {
      console.log(`mapa ${m}: no se abre`);
      continue;
    }
    const who = (mapCharacters(map) ?? []).map(
      (c) => `// pj ${c.id} modelo ${c.model} guion ${c.script} marca ${c.flag} mov ${c.movement} ve ${c.sight} dato ${c.param} en ${c.x},${c.y}`,
    );
    const { events } = map;
    const ev = new DataView(events.buffer, events.byteOffset, events.length);
    let at = 12 + events[4] * 0x14 + events[5] * 0x30;
    for (let i = 0; i < events[6]; i++, at += 24) who.push(`// puerta ${i} → mapa ${ev.getUint16(at, true)}`);
    for (let i = 0; i < events[7]; i++, at += 24) {
      const u = (n: number) => ev.getUint16(at + n * 2, true);
      who.push(`// casilla guion ${u(0)} si V${u(2)}==${u(1)} en ${u(6)},${u(7)} de ${u(8)}x${u(9)}`);
    }
    const load = events.subarray(ev.getUint32(0, true) + 4);
    write(`i${String(m).padStart(3, '0')}`, `// mapa ${m} ${place(m)}: al cargarlo`, load);
    write(`m${String(m).padStart(3, '0')}`, [`// mapa ${m} ${place(m)}`, ...who].join('\n'), map.scripts);
  }
  for (let i = 0; ; i++) {
    const file = await store.file(COMMON, i).catch(() => null);
    if (!file) break;
    write(`c${String(i).padStart(3, '0')}`, `// comun ${i}`, file);
  }
  writeFileSync(
    join(out, 'peticiones.tsv'),
    [...used]
      .sort((a, b) => b[1] - a[1])
      .map(([id, n]) => `n_${id.toString(16)}\t${NAMES[id] ?? ''}\t${n}`)
      .join('\n'),
  );
  writeFileSync(join(out, 'usos.tsv'), [...new Set(uses)].sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).join('\n'));
  console.log(`órdenes sin leer: ${bad}; textos ${texts.length}; peticiones ${used.size}`);
}
if (process.argv[1]?.includes('oras-scripts'))
  main().catch((e) => {
    console.error(e);
    process.exitCode = 1;
  });
