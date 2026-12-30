import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';

const root = join(__dirname, '..');
const files = readdirSync(root, { recursive: true }).filter((file) => !file.includes('node_modules') && /\.(?:[cm]?[jt]sx?|py)$/.test(file));
test.each(files)('%s no entra en el motor ni fija direcciones de RAM', (file) => {
  const code = readFileSync(join(root, file), 'utf8');
  expect(
    code.match(/(?:from\s*|import\s*\(?|require\()\s*['"][^'"]*packages[\\/]engines[\\/][^'"]+[\\/]src\b|\b0x0?2[0-3][a-f0-9_]{5}\b/i)?.[0],
  ).toBeUndefined();
});
