export const es = {
  follow: {
    button: 'Seguir',
    following: 'Siguiendo',
    label: (name: string) => `Seguir a ${name}`,
    title: 'Una etiqueta y una flecha encima del juego te dicen dónde está',
  },
  /** Dónde está un amigo seguido, tras su nombre en la etiqueta. */
  where: {
    here: 'aquí',
    tiles: (n: number) => `${n} ${n === 1 ? 'casilla' : 'casillas'}`,
    otherMap: 'en otro mapa',
    playing: (game: string) => `juega a ${game}`,
  },
};

export type Texts = typeof es;
