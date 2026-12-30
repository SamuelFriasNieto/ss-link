export const es = {
  /** Por qué no está algo del juego. */
  noMemory: 'No hay memoria del juego',
  noParty: 'No se encuentra el equipo en la memoria',
  noRepel: 'Esta versión del juego no permite el repelente constante',

  level: (n: number) => `Nv. ${n}`,
  hp: (hp: number, max: number) => `PS ${hp}/${max}`,
  /** Lo que se lee en la barra de PS. */
  hpBar: (hp: number, max: number) => `PS ${hp} de ${max}`,
  egg: 'Huevo',
  /** Hacia dónde queda una casilla, y a cuántos pasos. */
  wayTo: {
    here: 'aquí',
    steps: (n: number, way: string) => `${n} ${n === 1 ? 'paso' : 'pasos'} ${way}`,
    /** Hacia dónde queda. */
    ways: {
      right: 'a la derecha',
      downRight: 'abajo a la derecha',
      down: 'abajo',
      downLeft: 'abajo a la izquierda',
      left: 'a la izquierda',
      upLeft: 'arriba a la izquierda',
      up: 'arriba',
      upRight: 'arriba a la derecha',
    },
  },
  close: 'Cerrar',
  total: 'Total',

  /** Lo que se puede ocultar de un Pokémon, en sus casillas. */
  monFields: {
    level: 'Nivel',
    item: 'Objeto',
    hp: 'PS',
    types: 'Tipos',
    nature: 'Naturaleza',
    ability: 'Habilidad',
    stats: 'Estadísticas',
    ivs: 'IVs',
    evs: 'EVs',
    moves: 'Movimientos',
  },
  stats: { hp: 'PS', atk: 'Ataque', def: 'Defensa', spa: 'At. Esp.', spd: 'Def. Esp.', spe: 'Velocidad' },
  /** Las columnas de la tabla de estadísticas. */
  statTable: { value: 'Valor', base: 'Base', iv: 'IV', ev: 'EV' },
  ivOf: (stat: string) => `IV de ${stat}`,

  /** Cada dato de la tarjeta: su nombre, a la izquierda. */
  facts: { nature: 'Naturaleza', ability: 'Habilidad', holds: 'Lleva', evYield: 'Al derrotarlo' },
  /** Los puntos de esfuerzo que da al derrotarlo, al lado de `facts.evYield`. */
  evs: (given: readonly { points: number; stat: string }[]) => given.map(({ points, stat }, i) => `${points} ${i === 0 ? 'PE ' : ''}de ${stat}`).join(' y '),
  neutralNature: 'neutra',
  unknownNature: 'Desconocida',
  /** Las 25, en el orden de los juegos (el número de la naturaleza). */
  natures: [
    'Fuerte',
    'Huraña',
    'Audaz',
    'Firme',
    'Pícara',
    'Osada',
    'Dócil',
    'Plácida',
    'Agitada',
    'Floja',
    'Miedosa',
    'Activa',
    'Seria',
    'Alegre',
    'Ingenua',
    'Modesta',
    'Afable',
    'Mansa',
    'Tímida',
    'Alocada',
    'Serena',
    'Amable',
    'Grosera',
    'Cauta',
    'Rara',
  ],
  types: {
    normal: 'Normal',
    fighting: 'Lucha',
    flying: 'Volador',
    poison: 'Veneno',
    ground: 'Tierra',
    rock: 'Roca',
    bug: 'Bicho',
    ghost: 'Fantasma',
    steel: 'Acero',
    unknown: '???',
    fire: 'Fuego',
    water: 'Agua',
    grass: 'Planta',
    electric: 'Eléctrico',
    psychic: 'Psíquico',
    ice: 'Hielo',
    dragon: 'Dragón',
    dark: 'Siniestro',
    fairy: 'Hada',
  },
  /** Lo que dice la Pokédex de una especie. */
  dex: { caught: 'Capturado', seen: 'Visto' },

  /** La tarjeta de un Pokémon. */
  card: {
    pinHint: 'Clic: ver movimientos',
    tabs: 'Qué se ve',
    data: 'Datos',
    moves: 'Movimientos',
  },
  /** Los apartados plegados de la ficha del salvaje. */
  sheet: { allData: 'Todos los datos', learns: 'Movimientos que aprende' },

  moves: {
    label: 'Movimientos',
    power: (n: number | null) => `Pot. ${n ?? '—'}`,
    categories: { physical: 'Físico', special: 'Especial', status: 'Estado' },
    reading: 'Leyendo los movimientos…',
    unreadable: 'No se pueden leer los movimientos de este juego.',
    detail: { category: 'Categoría', power: 'Potencia', accuracy: 'Precisión', pp: 'PP' },
    noMore: 'Ya no aprende más movimientos por nivel.',
    marked: (level: number) => `Marcados, los que aprende después del Nv. ${level}.`,
    byLevel: 'Movimientos por nivel',
    ahead: 'Por aprender',
    old: 'Anteriores',
    hideOld: 'Ocultar los anteriores',
    showOld: (n: number) => `Ver los anteriores (${n})`,
  },
};

export type Texts = typeof es;
