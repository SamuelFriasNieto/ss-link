import type { WildExtra, WildMethod, WildPeriod, WildVariant } from '@ss-link/family-pokemon';

export const es = {
  /** El título cuando no se sabe el sitio. */
  title: 'Salvajes',
  methods: {
    grass: 'Hierba',
    surf: 'Surf',
    'rock-smash': 'Golpe Roca',
    'old-rod': 'Caña Vieja',
    'good-rod': 'Caña Buena',
    'super-rod': 'Supercaña',
    'dark-grass': 'Hierba oscura',
    'tall-grass': 'Hierba muy alta',
    'shaking-grass': 'Hierba que se mueve',
    'dust-cloud': 'Nube de polvo',
    'bridge-shadow': 'Sombra en el puente',
    'rippling-surf': 'Surf en las ondas',
    'rippling-rod': 'Supercaña en las ondas',
    'yellow-flowers': 'Flores amarillas',
    'purple-flowers': 'Flores moradas',
    'red-flowers': 'Flores rojas',
    'rough-terrain': 'Terreno difícil',
    horde: 'Hordas',
    bush: 'Arbustos que se mueven',
    ceiling: 'Caen del techo',
    'sky-shadow': 'Sombras en el suelo',
    'trash-can': 'Cubos de basura',
    'dex-nav': 'Solo con el DexNav',
    'any-rod': 'Cualquier caña',
  } satisfies Record<WildMethod, string>,
  periods: {
    morning: 'Mañana',
    day: 'Día',
    night: 'Noche',
    spring: 'Primavera',
    summer: 'Verano',
    autumn: 'Otoño',
    winter: 'Invierno',
  } satisfies Record<WildPeriod, string>,
  variants: {
    swarm: 'Enjambre',
    'poke-radar': 'Pokéradar',
    daily: 'Pokémon del día',
    'special-tiles': 'En unas casillas',
    roaming: 'Errante',
    event: 'Evento',
    'battle-facility': 'Reto de combate',
    'sweet-scent': 'Con Dulce Aroma',
  } satisfies Record<WildVariant, string>,
  /** Lo que solo sale un día de la semana; el primero, el domingo. */
  weekdays: ['Los domingos', 'Los lunes', 'Los martes', 'Los miércoles', 'Los jueves', 'Los viernes', 'Los sábados'],
  /** Un método o una variante de un juego que esta versión de la app aún no conoce (ADR 0060). */
  other: 'Otros',
  /** Si lo que cambia una variante está hoy. */
  today: '(hoy)',
  notToday: '(hoy no)',
  /** De un errante, si está en este mapa. */
  isHere: '(está aquí)',
  isNotHere: '(no está aquí)',
  /** Lo que solo se enseña si se pide (ADR 0060). */
  extras: {
    title: 'Enseñar también',
    all: 'Todo',
    names: {
      tiles: 'Casillas exactas',
      roaming: 'Pokémon errantes',
      event: 'Pokémon de eventos',
      'battle-facility': 'Retos de combate',
    } satisfies Record<WildExtra, string>,
    onlyHidden: 'Aquí solo salen Pokémon de los que tienes ocultos.',
  },
  tiles: 'Casillas',
  /** Un nivel, o un margen («2–3»). */
  level: (n: string) => `Nv. ${n}`,
  /** Una probabilidad, o un margen; los números llegan ya escritos en este idioma. */
  percent: (n: string) => `${n} %`,
  noWild: 'Aquí no salen Pokémon salvajes.',
  /** Lo que se abre al pulsar una especie. */
  press: 'Pulsa para ver sus datos',
  mayHold: 'Puede llevar',
  learns: 'Movimientos que aprende',
  search: {
    label: 'Buscar en todos los mapas',
    placeholder: 'Buscar Pokémon u objeto',
    title: 'Busca en todos los mapas del juego',
    tooShort: 'Escribe al menos dos letras.',
    reading: 'Leyendo los mapas…',
    unreadable: 'No se pueden leer los salvajes de la ROM.',
    nothing:
      'No sale en ninguna tabla de encuentros. Aquí no están los árboles, la Zona Safari, el Bosque Blanco, algunos enjambres, el Safari Amistad, los errantes, los regalos ni las evoluciones.',
    onlyHidden: 'Solo sale en lo que tienes oculto: mira en «Enseñar también».',
    places: (n: number) => (n === 1 ? 'En 1 sitio' : `En ${n} sitios`),
    noPlace: 'Sitio sin nombre',
    here: 'Estás aquí',
    more: (n: number) => `Y ${n} sitios más: escribe algo más para afinar.`,
  },
};

export type Texts = typeof es;
