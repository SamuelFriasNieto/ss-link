import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { reportFor } from './reviews.mjs';

const read = (name) => readFileSync(fileURLToPath(new URL(`../../.claude/agents/${name}.md`, import.meta.url)), 'utf8');

// La puerta nombra estos agentes (ADR 0034): el completo para contratos y harness, el ligero para lo demás y los arreglos.
describe.each([
  { name: 'revisor', model: 'opus', level: 'full' },
  { name: 'revisor-ligero', model: 'sonnet', level: 'light' },
])('agente $name', ({ name, model, level }) => {
  test('tiene frontmatter válido, su modelo y puede escribir su informe', () => {
    const fm = /^---\r?\n([\s\S]*?)\r?\n---/.exec(read(name))?.[1] ?? '';
    expect(fm).toMatch(new RegExp(`^name: ${name}$`, 'm'));
    expect(fm).toMatch(/^description: .+/m);
    expect(fm).toMatch(new RegExp(`^model: ${model}$`, 'm'));
    expect(/^tools: (.+)$/m.exec(fm)?.[1].split(/,\s*/)).toEqual(expect.arrayContaining(['Read', 'Grep', 'Glob', 'Bash', 'Write']));
  });

  test('la puerta entiende su plantilla de informe y sabe qué revisor lo escribió', () => {
    const template = /<!-- plantilla-informe -->\r?\n```markdown\r?\n([\s\S]*?)\r?\n```/.exec(read(name))?.[1];
    expect(template).toBeTruthy();
    const dir = mkdtempSync(join(tmpdir(), 'sslink-revisor-'));
    try {
      const filled = template.replace('<tree>', 'T9').replace('<base>', 'B1').replace('<round>', '2').replace('<true|false>', 'true');
      writeFileSync(join(dir, 'T9.md'), filled);
      expect(reportFor(dir, 'T9')).toMatchObject({ tree: 'T9', base: 'B1', round: 2, blocking: true, level });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
