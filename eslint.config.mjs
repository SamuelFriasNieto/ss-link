// Lint de todo el monorepo. Las reglas de capas las comprueba tools/layers (ver CLAUDE.md).
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import globals from 'globals';

export default tseslint.config(
  {
    ignores: ['**/node_modules/**', '**/dist/**', 'cores/**', '**/fixtures/**', '.superpowers/**', '.claude/worktrees/**', '**/coverage/**'],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
  },
  {
    // El código de FFI (koffi) trabaja con punteros sin tipo.
    files: ['**/libretro.ts', '**/libretro-desktop/src/**'],
    rules: { '@typescript-eslint/no-explicit-any': 'off' },
  },
  {
    files: ['**/*.test.ts', '**/*.test.tsx', '**/test/**', 'tools/**/*.js'], // los scripts .js de tools/ son CommonJS
    rules: { '@typescript-eslint/no-require-imports': 'off' },
  },
);
