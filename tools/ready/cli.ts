// Lo que hay que comprobar de un cambio antes de abrir su PR, en una sola orden: formato, lint, tipos, tests, build y las pruebas con
// el juego real, en el motor de Rust (ADR 0083), que tocan por los archivos cambiados (`choose.ts`), lo más a la vez que se puede (`run.ts`).
// Uso: pnpm ready [--plan] [--only <código>:<prueba>,…]
//   --plan   solo dice qué correría      --only   solo esas pruebas con el juego, sin las comprobaciones
// Las partidas son copias de las fijas de `.pruebas/fijas/<código>.sav`, en el clon principal. Las ROMs se buscan por su
// código en `.pruebas/roms` y en Descargas; SS_LINK_ROMS dice otra carpeta.
import { coreFile } from '@ss-link/adapter-libretro-desktop';
import { execFileSync, spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { type CaseResult, forkCase, SLOTS, takeSlot } from '../duo-battle/batch';
import { whyNoMotor } from '../rust/motor';
import { choose } from './choose';
import { findRoms, findSaves } from './games';
import { type Job, ownEnv, runAll } from './run';
import { codeOf, exists, fromScratch, launch, systemOf } from './tests';

const root = resolve(__dirname, '..', '..');
const CHECKS = ['format:check', 'lint', 'typecheck', 'test', 'build'];
/** Ninguna de las pruebas elegidas llega a tanto: la que pasa se ha colgado. */
const MOST_SECONDS = 420;
/** Lo que tarda una prueba, y las comprobaciones juntas, más o menos: para decir cuánto va a tardar todo. */
const USUAL_SECONDS = 60;

const git = (...args: string[]) => execFileSync('git', ['-c', 'core.quotepath=false', ...args], { cwd: root, encoding: 'utf8' }).trim();
const lines = (text: string) => text.split(/\r?\n/).filter(Boolean);

/** Lo que cambia la rama, también sin commit. */
function changed(): string[] {
  const base = git('merge-base', 'HEAD', 'origin/main');
  return [...new Set([...lines(git('diff', '--name-only', '--no-renames', base)), ...lines(git('ls-files', '--others', '--exclude-standard'))])];
}

function check(name: string): Job {
  return {
    id: name,
    run: () =>
      new Promise<CaseResult>((done) => {
        const start = Date.now();
        const child = spawn(`pnpm ${name}`, { cwd: root, env: ownEnv(process.env), shell: true, stdio: ['ignore', 'pipe', 'pipe'] });
        const parts: Buffer[] = [];
        for (const stream of [child.stdout, child.stderr]) stream.on('data', (d: Buffer) => parts.push(d));
        child.once('error', (err) => parts.push(Buffer.from(String(err))));
        child.once('close', (code) =>
          done({ state: code === 0 ? 'bien' : 'mal', output: Buffer.concat(parts).toString('utf8'), seconds: (Date.now() - start) / 1000 }),
        );
      }),
  };
}

async function main(): Promise<boolean> {
  const args = process.argv.slice(2).filter((a) => a !== '--');
  const only = args.includes('--only') ? (args[args.indexOf('--only') + 1] ?? '').split(',').filter(Boolean) : null;
  if (only && (!only.length || only.some((id) => !/^[A-Z0-9]{4}:./.test(id)))) throw new Error('--only necesita pruebas como IPGS:sala,CPUS:tope');
  const unknown = only?.filter((id) => !exists(id)) ?? [];
  if (unknown.length) throw new Error(`No existe la prueba ${unknown.join(', ')}`);
  const { tests, look } = only ? { tests: only, look: [] } : choose(changed());

  const clone = dirname(git('rev-parse', '--path-format=absolute', '--git-common-dir'));
  const fixed = join(clone, '.pruebas', 'fijas');
  const saves = findSaves(fixed);
  const roms = tests.length
    ? await findRoms([process.env.SS_LINK_ROMS ?? '', join(clone, '.pruebas', 'roms'), join(homedir(), 'Downloads')].filter(Boolean))
    : new Map<string, string>();
  const ready = tests.filter((id) => roms.has(codeOf(id)) && (fromScratch(id) || saves.has(codeOf(id))));
  const missing = tests.filter((id) => !ready.includes(id));
  // Quien pide una prueba por su nombre quiere verla correr: sin ella no hay «Todo bien».
  if (only && missing.length) throw new Error(`Falta la ROM o la partida fija (${join(fixed, '<código>.sav')}) de ${missing.join(', ')}`);
  const notes = [
    ...(missing.length ? [`SIN PROBAR, porque falta la ROM o su partida fija (${join(fixed, '<código>.sav')}): ${missing.join(', ')}`] : []),
    ...look,
  ];

  console.log(tests.length ? `Pruebas con el juego: ${ready.join(', ') || 'ninguna'}` : 'El cambio no pide pruebas con el juego.');
  if (ready.length) console.log(`Tardará unos ${Math.ceil((USUAL_SECONDS + (ready.length * USUAL_SECONDS) / SLOTS) / 60)} min.`);
  const tell = () => notes.length && console.log(`\nAdemás:\n${notes.map((n) => `- ${n}`).join('\n')}`);
  if (args.includes('--plan')) {
    tell();
    return true;
  }
  const lacking = [...new Set(ready.map((id) => coreFile(systemOf(id))))].filter((core) => !existsSync(join(root, 'cores', core)));
  if (lacking.length) throw new Error(`Falta ${lacking.join(' y ')} en cores/: cópialo del clon principal o usa \`pnpm fetch-core\``);

  const why = ready.length ? whyNoMotor() : null;
  if (why) throw new Error(why);

  const work = mkdtempSync(join(tmpdir(), 'ss-link-ready-'));
  process.on('exit', () => rmSync(work, { recursive: true, force: true }));
  const copies = new Map<string, string>();
  for (const code of new Set(ready.filter((id) => !fromScratch(id)).map(codeOf))) {
    copies.set(code, join(work, `${code}.sav`));
    copyFileSync(saves.get(code)!, copies.get(code)!);
  }
  const games = ready.map((id): Job => {
    const { cli, args: options } = launch(id, roms.get(codeOf(id))!, copies.get(codeOf(id)) ?? '', join(work, id.replace(':', '-')));
    return { id, run: () => forkCase(cli, options, MOST_SECONDS) };
  });
  const ok = await runAll({
    checks: only ? [] : CHECKS.map(check),
    games,
    missing,
    slot: () => takeSlot(),
    say: (text) => console.log(text),
  });
  tell();
  return ok;
}

main().then(
  (ok) => process.exit(ok ? 0 : 1),
  (err: Error) => {
    console.error(err.message);
    process.exit(1);
  },
);
