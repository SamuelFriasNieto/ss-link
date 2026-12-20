// Compara los nombres de la ROM con los de la lista de la app.
export interface Difference {
  id: number;
  /** El nombre de la lista de la app, o null si no lo tiene. */
  app: string | null;
  /** El nombre que escribe la ROM. */
  game: string;
}

type AppNames = (id: number) => string | null;

/** Los números que la app nombra y cuyo nombre en la ROM es otro, en orden. El 0 no es un nombre: no cuenta. */
export function differences(game: readonly string[], app: AppNames): Difference[] {
  const out: Difference[] = [];
  game.forEach((name, id) => {
    if (id === 0) return;
    const other = app(id);
    if (other !== null && other !== name) out.push({ id, app: other, game: name });
  });
  return out;
}

/** Los huecos que la app no nombra y en los que la ROM escribe algo, en orden. El 0 no cuenta. */
export function unnamed(game: readonly string[], app: AppNames): Difference[] {
  const out: Difference[] = [];
  game.forEach((name, id) => {
    if (id === 0 || name === '') return;
    if (app(id) === null) out.push({ id, app: null, game: name });
  });
  return out;
}
