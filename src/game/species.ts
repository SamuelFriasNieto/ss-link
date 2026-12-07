import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DATA_DIR } from './data-dir';

const NAMES: string[] = JSON.parse(readFileSync(join(DATA_DIR, 'species-es.json'), 'utf8'));

export function speciesName(id: number): string {
  return (id > 0 && NAMES[id]) || `#${id}`;
}
