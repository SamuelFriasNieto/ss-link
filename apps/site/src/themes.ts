// Los siete temas de la app. Sus colores están al principio de style.css, en `[data-theme='<id>']`; sus botones, en index.html.
export const THEMES = ['night', 'silver', 'coal', 'forest', 'grape', 'paper', 'sky'] as const;

/** `calm`: se cambia de golpe, sin el círculo que se extiende desde el botón. */
export function setUpThemes(calm: boolean): void {
  const root = document.documentElement;
  const buttons = Array.from(document.querySelectorAll<HTMLElement>('[data-pick]'));

  const pick = (chosen: HTMLElement) => {
    root.dataset.theme = chosen.dataset.pick;
    for (const b of buttons) b.setAttribute('aria-pressed', String(b === chosen));
    // el color de la barra del navegador, en el móvil
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', getComputedStyle(root).getPropertyValue('--page').trim());
  };

  for (const button of buttons) {
    button.addEventListener('click', () => {
      if (calm || !document.startViewTransition) return pick(button);
      const { left, top, width, height } = button.getBoundingClientRect();
      const [x, y] = [left + width / 2, top + height / 2];
      const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
      document
        .startViewTransition(() => pick(button))
        .ready.then(() => {
          root.animate(
            { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
            { duration: 700, easing: 'cubic-bezier(.55, 0, .2, 1)', pseudoElement: '::view-transition-new(root)' },
          );
        })
        .catch(() => {}); // si se elige otro a medias, el primero no llega a extenderse
    });
  }
}
