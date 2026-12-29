export const es = {
  /** Por qué no se puede. La interfaz le pone el punto. */
  unsupported: 'Este juego no permite la revancha',
  setting: {
    title: 'Revancha',
    label: 'Revancha con entrenadores vencidos',
    help: 'Al hablar con un entrenador o un líder de gimnasio al que ya has vencido, te pregunta si quieres volver a combatir. Lleva su equipo de siempre y da experiencia y dinero.',
  },
  question: {
    title: '¿Volver a combatir?',
    trainer: 'Ya has vencido a este entrenador. Lleva su equipo de siempre.',
    leader: 'Ya has vencido a este líder. Lleva su equipo de siempre: ganas experiencia y dinero, pero no se repiten ni la medalla ni la MT.',
    no: 'Ahora no',
    yes: 'Combatir',
  },
};

export type Texts = typeof es;
