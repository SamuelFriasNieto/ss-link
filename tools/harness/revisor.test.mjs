import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { reportFor } from './reviews.mjs';

const agent = readFileSync(fileURLToPath(new URL('../../.claude/agents/revisor.md', import.meta.url)), 'utf8');

test('el agente revisor tiene frontmatter válido y puede escribir su informe', () => {
  const fm = /^---\r?\n([\s\S]*?)\r?\n---/.exec(agent)?.[1] ?? '';
  expect(fm).toMatch(/^name: revisor$/m);
  expect(fm).toMatch(/^description: .+/m);
  expect(/^tools: (.+)$/m.exec(fm)?.[1].split(/,\s*/)).toEqual(expect.arrayContaining(['Read', 'Grep', 'Glob', 'Bash', 'Write']));
});

test('la plantilla de informe del revisor la entiende la puerta', () => {
  const template = /<!-- plantilla-informe -->\r?\n```markdown\r?\n([\s\S]*?)\r?\n```/.exec(agent)?.[1];
  expect(template).toBeTruthy();
  const dir = mkdtempSync(join(tmpdir(), 'sslink-revisor-'));
  try {
    const filled = template.replace('<tree>', 'T9').replace('<base>', 'B1').replace('<round>', '2').replace('<true|false>', 'true');
    writeFileSync(join(dir, 'T9.md'), filled);
    expect(reportFor(dir, 'T9')).toMatchObject({ tree: 'T9', base: 'B1', round: 2, blocking: true });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
