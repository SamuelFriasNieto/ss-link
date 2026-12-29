export const es = {
  /** El título de un salvaje. */
  wildMon: (species: string) => `${species} salvaje`,
  level: (n: number) => `Nv. ${n}`,
  /** Un entrenador del que no se ha leído el nombre. */
  trainer: 'Entrenador',
  settings: {
    title: 'Rival en combate',
    help: 'Qué datos del rival se ven en el panel durante un combate.',
    /** Cada grupo de casillas y, para los lectores de pantalla, el de sus datos. */
    wild: { title: 'Salvajes', fields: 'Datos de salvajes' },
    trainers: { title: 'Entrenadores', fields: 'Datos de entrenadores' },
    show: 'Verlos',
    all: 'Marcar todo',
    none: 'Desmarcar todo',
    hideUnseen: 'Ocultar los que aún no han salido',
    evYields: 'Mostrar los puntos de esfuerzo que da al derrotarlo (también en Salvajes)',
  },
};

export type Texts = typeof es;
