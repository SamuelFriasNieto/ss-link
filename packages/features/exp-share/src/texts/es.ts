export const es = {
  /** Por qué no se puede. La interfaz le pone el punto. */
  unsupported: 'Este juego no permite repartir la experiencia',
  /** Las notificaciones del tope de nivel. */
  capFailed: (reason: string) => `No se pudo aplicar el tope de nivel. ${reason}`,
  capReached: (nickname: string, level: number) => `${nickname} ha llegado al tope de nivel (Nv. ${level})`,
  title: 'Tu equipo',
  share: 'Experiencia para el resto del equipo',
  off: 'Apagado',
  percent: (n: number) => `${n} %`,
  help: 'Los Pokémon que no combaten ganan esta parte de la experiencia de los que sí, también en los combates en pareja. Los que combaten no pierden nada. Los puntos de esfuerzo van enteros, y con esto encendido el objeto Repartir Experiencia no hace nada más.',
  cap: {
    label: 'Tope de nivel',
    offset: 'Desfase',
    /** El siguiente líder y, con el tope puesto, el del jugador (null: sin tope). */
    next: (leader: string, level: number, limit: number | null) =>
      `Siguiente líder: ${leader}, Nv. ${level} · ${limit === null ? 'Sin tope' : `Tu tope: Nv. ${limit}`}`,
    help: 'Al llegar al tope, tus Pokémon dejan de ganar experiencia en combate. El tope se ajusta con tus medallas y solo se aplica a tu juego.',
  },
};

export type Texts = typeof es;
