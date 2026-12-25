// Los temas. Sus colores están al principio de style.css, en `[data-theme='<id>']`; aquí, solo cuáles hay.
export const THEMES = [
  { id: 'night', label: 'Noche' },
  { id: 'silver', label: 'Plata' },
  { id: 'coal', label: 'Carbón' },
  { id: 'forest', label: 'Bosque' },
  { id: 'grape', label: 'Uva' },
  { id: 'paper', label: 'Papel' },
  { id: 'sky', label: 'Cielo' },
  { id: 'high-contrast', label: 'Alto contraste' },
] as const;

export type ThemeId = (typeof THEMES)[number]['id'];
