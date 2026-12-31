// Comprobaciones con git real sobre la configuración del repositorio y de la puerta.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, test } from 'vitest';
import { classifyChange } from './classify.mjs';
import { diffNumstat, EMPTY_TREE, realGit } from './git.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const ignored = (path) => {
  try {
    execFileSync('git', ['check-ignore', '-q', '--no-index', path], { cwd: ROOT, stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
};

describe('el repositorio ignora lo que la puerta no debe pedir que se añada', () => {
  test('worktrees de Claude Code y volcados de RAM', () => {
    expect(ignored('.claude/worktrees/x/packages/core/src/a.ts')).toBe(true);
    expect(ignored('tools/salida/runA-a.ram')).toBe(true);
  });

  test('la caché de Turborepo', () => {
    expect(ignored('.turbo/cache/x-meta.json')).toBe(true);
  });

  test('partidas y sus copias de seguridad (nunca se versionan)', () => {
    expect(ignored('saves/juego.sav')).toBe(true);
    expect(ignored('saves/juego.sav.bak')).toBe(true);
  });

  test('los diseños y planes de las skills no se versionan (ADR 0055)', () => {
    expect(ignored('docs/superpowers/specs/2026-12-19-x-design.md')).toBe(true);
    expect(ignored('docs/superpowers/plans/2026-12-19-x.md')).toBe(true);
  });

  test('oxlint no entra en los worktrees de Claude Code', () => {
    const config = JSON.parse(readFileSync(join(ROOT, '.oxlintrc.json'), 'utf8'));
    expect(config.ignorePatterns).toContain('.claude/worktrees/**');
  });

  test('oxfmt tampoco, ni toca los datos ni los textos, que van colocados a mano', () => {
    const { ignorePatterns } = JSON.parse(readFileSync(join(ROOT, '.oxfmtrc.json'), 'utf8'));
    for (const path of ['.claude/worktrees/**', '**/fixtures/**', '**/*.json', '**/*.md', '**/*.html']) expect(ignorePatterns).toContain(path);
  });

  test('oxfmt va con la versión exacta: otra puede cambiar el formato de todo', () => {
    const { devDependencies } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
    expect(devDependencies.oxfmt).toMatch(/^\d+\.\d+\.\d+$/);
  });
});

describe('realGit', () => {
  const dirs = [];
  afterEach(() => {
    for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
  });

  test('las rutas con tildes llegan tal cual (si no, escaparían al criterio del harness)', () => {
    const dir = mkdtempSync(join(tmpdir(), 'sslink-git-'));
    dirs.push(dir);
    const git = realGit(dir);
    git(['init', '-q']);
    execFileSync('git', ['config', 'core.quotepath', 'true'], { cwd: dir });
    writeFileSync(join(dir, 'revisión.md'), 'hola\n');
    git(['add', '-A']);
    const tree = git(['write-tree']).trim();
    expect(diffNumstat(git, EMPTY_TREE, tree).map((c) => c.path)).toContain('revisión.md');
  });
});

describe('formatos de red', () => {
  test('todo archivo que valida mensajes de otros jugadores cuenta como contrato', () => {
    // `parseX(x: unknown)` es como se valida lo que llega por la sala; `parseServerMsg`/`parseClientMsg` reciben texto.
    const files = execFileSync(
      'git',
      ['grep', '-lE', 'function parse[A-Za-z]+\\((x: unknown|text: string)', '--', 'packages/*.ts', 'apps/*.ts', ':!*.test.ts'],
      { cwd: ROOT, encoding: 'utf8' },
    )
      .trim()
      .split('\n');
    expect(files).toContain('packages/adapters/network-websocket/src/protocol.ts');
    expect(files).toContain('apps/desktop/src/renderer/room-chat.ts');
    for (const path of files) expect(classifyChange([{ path, added: 1, removed: 0, status: 'M' }]).level, path).toBe('full');
  });
});

describe('ganchos de la puerta (ADR 0034)', () => {
  const read = (path) => JSON.parse(readFileSync(join(ROOT, path), 'utf8'));

  test('el pre-commit y el pre-push pasan por la puerta', () => {
    const hooks = read('package.json')['simple-git-hooks'];
    expect(hooks['pre-commit']).toBe('node tools/harness/gate.mjs git-hook');
    expect(hooks['pre-push']).toBe('node tools/harness/gate.mjs push');
  });

  test('la puerta, la CI y `pnpm ready` comprueban el formato, y solo la puerta formatea', () => {
    const text = (path) => readFileSync(join(ROOT, path), 'utf8');
    expect(text('tools/harness/gate.mjs')).toMatch(/const QUICK = \['format:check'/);
    expect(text('tools/ready/cli.ts')).toMatch(/const CHECKS = \['format:check'/);
    const runs = Array.from(text('.github/workflows/ci.yml').matchAll(/run: (pnpm format.*)/g), (m) => m[1].trim());
    expect(runs).toEqual(['pnpm format:check']);
  });

  test('Claude Code no ejecuta comprobaciones al final de cada turno', () => {
    expect(read('.claude/settings.json').hooks?.Stop).toBeUndefined();
  });
});

describe('reglas deny', () => {
  const deny = JSON.parse(readFileSync(join(ROOT, '.claude/settings.json'), 'utf8')).permissions.deny;
  const rules = [
    'gh pr merge:*',
    'gh repo delete:*',
    'gh repo edit:*',
    'gh api *-X DELETE*',
    'gh api *--method DELETE*',
    'gh secret:*',
    'gh ruleset:*',
    'gh label delete:*',
    // ready-for-agent la pone el propietario: Claude crea issues (al dividir uno grande) pero sin marcarlos
    'gh issue edit *ready-for-agent*',
    'gh issue create *ready-for-agent*',
    'git push origin main',
    'git push origin main *',
    'git push origin HEAD:main*',
    'git push -u origin main*',
    'git branch -D main',
    // con la sesión de gh de Samuel (administrador del repositorio), los rulesets solo los protege esta lista
    'gh api *rulesets*',
    'gh api *branches/*/protection*',
    'gh api *pulls/*/merge*',
    'gh api *--method=DELETE*',
    'gh api *-XDELETE*',
    'git push *refs/heads/main*',
  ];

  test('Claude no puede unir, borrar el repo, cambiar reglas ni publicar en main', () => {
    for (const rule of rules) {
      expect(deny, rule).toContain(`Bash(${rule})`);
      expect(deny, rule).toContain(`PowerShell(${rule})`);
    }
  });
});

test('la CI se ejecuta en los push a main', () => {
  const ci = readFileSync(join(ROOT, '.github/workflows/ci.yml'), 'utf8');
  expect(ci).toMatch(/push:\s*\n\s*branches: \[main\]/);
});

test('el ADR 0054 no manda retirar la carpeta de ROMs y partidas que usa /trabajar-issue', () => {
  const skill = readFileSync(join(ROOT, '.claude/skills/trabajar-issue/SKILL.md'), 'utf8');
  const adr = readFileSync(join(ROOT, 'docs/adr/0054-se-retiran-los-agentes-autonomos.md'), 'utf8');
  const recursos = skill.match(/`(C:\\[^`]*?\\recursos)\\recursos\.json`/)?.[1];
  expect(recursos).toBeTruthy();
  expect(adr.toLowerCase()).toContain(`se queda \`${recursos}\``.toLowerCase());
});

describe('los ADRs (ADR 0055)', () => {
  const dir = join(ROOT, 'docs/adr');
  const files = readdirSync(dir).filter((f) => f.endsWith('.md'));

  test('cada uno tiene un número propio, que es el de su título', () => {
    const numbers = files.map((f) => f.slice(0, 4));
    expect(numbers.filter((n, i) => numbers.indexOf(n) !== i)).toEqual([]);
    for (const f of files) expect(readFileSync(join(dir, f), 'utf8'), f).toMatch(new RegExp(`^# ${f.slice(0, 4)}\\. `));
  });

  test('no llevan estado: los que hay en main son los que valen', () => {
    for (const f of files) expect(readFileSync(join(dir, f), 'utf8'), f).not.toMatch(/^- Estado:/m);
  });
});
