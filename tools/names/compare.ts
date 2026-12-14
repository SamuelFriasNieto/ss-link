// Compara los nombres de la ROM con los de la lista de la app.
export interface Difference {
  id: number;
  /** El nombre de la lista de la app, o null si no lo tiene. */
  app: string | null;
  /** El nombre que escribe la ROM. */
  game: string;
}

/** Los números cuyo nombre en la ROM no es el de la lista de la app, en orden. El 0 no es un nombre: no cuenta. */
export function differences(game: readonly string[], app: (id: number) => string | null): Difference[] {
  const out: Difference[] = [];
  game.forEach((name, id) => {
    if (id === 0) return;
    const other = app(id);
    if (other !== name) out.push({ id, app: other, game: name });
  });
  return out;
}
