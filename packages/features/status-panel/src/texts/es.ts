export const es = {
  you: 'Tú',
  waiting: 'Esperando datos del juego…',
  foundByScan: 'equipo encontrado automáticamente',
  heal: {
    button: 'Curar',
    healing: 'Curando…',
    label: 'Curar el equipo',
    ready: 'Curar el equipo como en un Centro Pokémon: todos los PS, sin estados y los PP al máximo',
    /** Por qué no se puede curar ahora, al pasar el ratón por el botón. */
    blocked: {
      battle: 'No se puede durante un combate',
      'not-on-field': 'Sal al mapa para curar',
      healthy: 'Tu equipo ya está en plena forma',
    },
  },
  /** Las notificaciones de cómo ha acabado la cura. */
  healResult: {
    healed: '¡Tu equipo está como nuevo!',
    healthy: 'Tu equipo ya está en plena forma',
    battle: 'No se puede curar durante un combate',
    'not-on-field': 'Sal al mapa para curar',
    timeout: 'El juego no ha respondido: prueba otra vez',
    unsupported: 'Este juego no sabe curar',
  },
};

export type Texts = typeof es;
