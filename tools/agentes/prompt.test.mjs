import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';

const read = (name) => readFileSync(new URL(`./${name}`, import.meta.url), 'utf8');

describe('los prompts del agente explican cómo borrar sin que salte la comprobación de seguridad de Claude Code', () => {
  // `rm -f "$C"/*.png` lo rechaza siempre esa comprobación (también con bypassPermissions): si $C viniera vacía, sería
  // `rm -f /*.png`. Sin nadie delante, el borrado falla. Se borra la carpeta entera, con ruta literal o "${C:?}".
  for (const name of ['prompt.md', 'prompt-ci.md']) {
    test(name, () => {
      const prompt = read(name);
      expect(prompt).toContain('${C:?}');
      expect(prompt).toMatch(/nunca[^\n]*"\$C"\/\*/i);
    });
  }
});
