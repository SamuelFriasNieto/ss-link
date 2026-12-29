// Los temas. Sus colores están al principio de style.css, en `[data-theme='<id>']`; aquí, solo cuáles hay. Sus nombres, en `src/texts`.
export const THEMES = ['night', 'silver', 'coal', 'forest', 'grape', 'paper', 'sky', 'high-contrast'] as const;

export type ThemeId = (typeof THEMES)[number];
