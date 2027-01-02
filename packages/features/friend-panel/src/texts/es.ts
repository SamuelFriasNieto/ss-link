import type { DuoSettings } from '@ss-link/family-pokemon';

/** «a», «a y b», «a, b y c». */
const list = (items: readonly string[]) => (items.length < 2 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} y ${items.at(-1)}`);
/** Los contrarios o los capturados: como mucho dos, y puede faltar algún nombre. */
const pair = (names: readonly string[]) => names.filter(Boolean).join(' y ');

export const es = {
  accept: 'Aceptar',
  decline: 'Rechazar',
  cancel: 'Cancelar',
  noGame: 'Sin juego',
  /** Quien ya no está en la sala, y no se sabe cómo se llama. */
  someone: 'Tu amigo',
  otherPlayer: 'otro jugador',

  /** Por qué no se puede trabajar con un amigo, o no se ve su equipo. */
  reasons: {
    noGame: 'Sin juego cargado',
    otherGeneration: 'Juega a otra generación: solo podéis hablar por el chat',
    noPanel: 'Su app no tiene el panel de amigos',
    otherFamily: 'Juega a un juego de otra familia',
    otherWire: (version: number | null) => `Usa otro formato de datos de Pokémon (versión ${version ?? 'desconocida'})`,
    unreadable: 'Ha enviado datos que no se entienden',
    nothingYet: 'Aún no ha enviado datos',
    noParty: 'Su equipo no está disponible',
  },

  friend: {
    fighting: (name: string) => `En combate con ${name}`,
    playing: (game: string) => `Juega a ${game}`,
    emptyParty: 'Sin Pokémon en el equipo',
    otherGame: (name: string) => `${name} juega a otro juego: algún nivel puede no coincidir.`,
  },

  /** La historia en pareja. */
  duo: {
    ask: 'Jugar en pareja',
    end: 'Deshacer pareja',
    waiting: (name: string) => `Esperando a que ${name} conteste…`,
    tag: 'tu pareja',
    partner: 'tu pareja',
    absent: (name: string, why: string) => `Tu pareja en esta partida: ${name} · ${why}`,
    otherGeneration: 'juega a otra generación',
    notInRoom: 'no está en la sala',
    goTo: (place: string) => `Para seguir la historia, entra en ${place} y vuelve a salir.`,
    /** Antes de pedirlo. Lo que se comparte (`shares`) lo leen los dos. */
    asking: {
      title: (name: string) => `¿Jugar en pareja con ${name}?`,
      yes: 'Pedírselo',
      skip: 'No volver a mostrar este aviso',
    },
    asked: {
      title: '¿Jugar en pareja?',
      who: (name: string) => `${name} quiere jugar en pareja contigo en esta partida.`,
    },
    shares: {
      battles: 'Podréis unir fuerzas en los combates contra entrenadores y Pokémon salvajes, si vuestro juego lo permite.',
      bosses: 'Lo que gane cada uno contra un jefe contará en la partida del otro.',
      trainers: 'Los entrenadores que venza cada uno contarán en la partida del otro.',
      forGood: 'No se puede deshacer: lo que recibas se queda en tu partida cuando guardes, aunque luego deshagáis la pareja.',
      map: 'Para veros en el mapa no hace falta: basta con estar en la misma sala.',
    },
    ending: {
      title: (name: string) => `¿Deshacer la pareja con ${name}?`,
      keep: 'Lo que ya tienes se queda en tu partida.',
      no: 'No',
      yes: 'Deshacer',
    },
    /** Notificaciones. */
    declined: (name: string) => `${name} no ha aceptado`,
    taken: (name: string) => `${name} ya tiene pareja en su partida`,
    ended: (name: string) => `${name} ha deshecho la pareja`,
    settingsChanged: (name: string) => `${name} ha cambiado los ajustes del próximo combate en pareja.`,
    /** `bosses`: los jefes que ha vencido; `got`: lo que te llega por ello. */
    news: (name: string, bosses: readonly string[], got: readonly string[]) =>
      `${name} ha vencido a ${list(bosses).replace(/ y /, ' y a ')}: ${got.length ? `tienes ${list(got)}` : 'ya cuenta también en tu partida'}. Guarda la partida para conservarlo.`,
  },

  /** Los combates en pareja. */
  battle: {
    unavailable: (why: string) => `Sin combates en pareja. ${why}`,
    /** Lo dice el juego de la pareja, en tu idioma o, si te llega en otro, sin el detalle. */
    partnerWhy: (name: string, why: string) => `${name}: ${why}`,
    partnerCannot: (name: string) => `Ahora mismo, ${name} no puede.`,
    always: 'Te unes siempre a sus combates.',
    askFirst: 'Preguntarme antes',
    joinWild: 'Unirme a los salvajes de mi pareja',
    awaits: (name: string, names: readonly string[]) => `${name} te espera ante ${names.join(' y ') || 'un miembro de la Liga'}.`,
    awaitsMore:
      'Al llegar, entras a su lado. Si te unes desde aquí, ganas la experiencia y el premio, pero tu Liga no avanza, y si perdéis vuelves al Centro Pokémon.',
    joinFromHere: 'Unirme desde aquí',
    asked: {
      title: '¡Combate en pareja!',
      who: (names: readonly string[], partner: string) => `${names.join(' y ') || 'Un entrenador'} ${names.length > 1 ? 'han' : 'ha'} retado a ${partner}.`,
      question: '¿Te unes? Llevas a tus tres primeros Pokémon.',
      always: 'Unirme siempre sin preguntar',
      no: 'Ahora no',
      yes: 'Unirme',
    },
    waiting: {
      title: (partner: string) => `Esperando a ${partner}`,
      coming: 'Se une al combate. Empezará en cuanto esté libre en su partida.',
      later: (partner: string) => `${partner} viene por la Liga: esperamos hasta que llegue aquí. Mientras, puede unirse desde donde está.`,
      asking: 'Le hemos preguntado si se une al combate.',
      alone: 'Pelear a solas',
    },
    learn: {
      title: (pokemon: string, move: string) => `${pokemon} quiere aprender ${move}`,
      question: 'Pero ya sabe cuatro movimientos. ¿Cuál olvida?',
      skip: (move: string) => `No aprender ${move}`,
    },
    /** Notificaciones al acabar. `ups`: lo que gana cada uno, ya escrito (`gains` o `levels`), con un espacio delante. */
    levels: (name: string, level: number) => ` ${name} sube al nivel ${level}.`,
    gains: (name: string, points: number, level?: number) =>
      ` ${name} gana ${points} puntos de experiencia${level === undefined ? '' : ` y sube al nivel ${level}`}.`,
    lost: (names: readonly string[], wild: boolean, ups: string) => `Habéis perdido contra ${pair(names) || (wild ? 'los salvajes' : 'el entrenador')}.${ups}`,
    won: (names: readonly string[], prize: number, ups: string) =>
      `¡Habéis vencido a ${pair(names) || 'el entrenador'}! Ganas ${prize} Pokécuartos.${ups} Guarda la partida para conservarlo.`,
    caught: (names: readonly string[]) => `Has capturado a ${pair(names)}.`,
    save: (news: string) => `${news} Guarda la partida para conservarlo.`,
    /** La pareja se ha ido a medio combate: qué pasa con el tuyo. */
    leftGamePlays: (name: string) => `${name} se ha ido: el juego elige por sus Pokémon hasta que acabe el combate.`,
    leftAlone: (name: string, foes: readonly string[]) => `${name} se ha ido: peleas a solas contra ${pair(foes)}.`,
    leftVoid: (name: string) => `${name} se ha ido: el combate no cuenta, y sigues donde estabas.`,
  },

  /** Los ajustes de los combates, en Ajustes → Partida. */
  settings: {
    duo: 'Combates en pareja',
    duoMore: (partner: string) => `Tú y ${partner} compartís estos ajustes, también cuando uno pelea a solas. Los cambios se aplican desde el próximo combate.`,
    solo: 'Combates a solas',
    soloMore: 'Para los combates contra entrenadores. Los cambios se aplican desde el próximo combate.',
    /** Con qué se iguala: delante de « +3». */
    duoLevel: 'Pareja',
    soloLevel: 'Tu nivel',
    difficulty: 'Dificultad',
    difficulties: {
      Normal: 'Los jefes conservan su equipo.',
      Hard: 'Hasta dos Pokémon de más por jefe.',
      Harder: 'Cada jefe completa su equipo si puede.',
    } satisfies Record<DuoSettings['difficulty'], string>,
    levels: 'Igualar niveles',
    bosses: 'Jefes',
    trainers: 'Entrenadores',
    asInGame: 'Como en el juego',
    story: 'Jugar en pareja',
    /** Recupera la explicación que se quita con `duo.asking.skip`. */
    explain: 'Explicar lo que se comparte antes de pedirla',
    soloLevelsMore:
      'Solo suben los niveles del contrario. Se toma el nivel más alto de tu equipo. Como el premio lo calcula el juego con el nivel del último Pokémon del entrenador, a solas se gana más dinero.',
    duoLevelsMore:
      'Solo suben los niveles del contrario. Se toma el nivel más alto de los Pokémon que lleva cada jugador al combate y se usa el menor de los dos.',
  },

  /** Los combates entre jugadores. */
  challenge: {
    button: 'Retar',
    battle: 'Combate',
    money: (n: number) => '₽' + String(n).replace(/(\d)(?=\d{3}$)/, '$1 '),
    title: (name: string) => `Retar a ${name}`,
    wager: 'Apuesta',
    noWager: 'Sin apuesta',
    all: 'Todo',
    exp: 'Con EXP y EVs',
    double: 'Combate doble',
    needTwo: 'Para un doble hacen falta dos Pokémon por equipo que puedan luchar.',
    send: 'Enviar reto',
    incoming: (name: string) => `${name} quiere combatir`,
    outgoing: (name: string) => `Esperando a ${name}`,
    withdraw: 'Cancelar reto',
    /** Lo que se juega, en una línea. */
    forMoney: (money: string) => `Por ${money}`,
    withExp: 'Con EXP',
    withoutExp: 'Sin EXP',
    single: 'Combate individual',
    /** Por qué no se puede retar. */
    reasons: {
      pending: 'Ya hay un reto',
      incompatible: 'Juego incompatible o sin anuncio',
      fewPokemon: 'Faltan Pokémon para combatir',
      badWager: 'Apuesta no disponible',
      /** El motivo del otro llega en otro idioma. */
      busy: (name: string) => `Ahora mismo, ${name} no puede combatir`,
      /** Estos los lee también el resto de la sala: 80 caracteres como mucho (`wire.ts`). */
      duo: 'En combate en pareja',
      fighting: (rival: string) => `En combate con ${rival}`,
      otherChallenge: 'Ocupado con otro reto',
    },
  },
  trade: {
    button: 'Intercambiar',
    unavailable: (why: string) => `Intercambiar: ${why}`,
    level: (n: number) => `Nv. ${n}`,
    egg: 'Huevo',
    incoming: (name: string) => `${name} quiere intercambiar Pokémon`,
    outgoing: (name: string) => `Esperando a ${name}`,
    withdraw: 'Cancelar petición',
    title: (name: string) => `Intercambio con ${name}`,
    yours: 'Tú das',
    theirs: (name: string) => `${name} da`,
    choose: 'Elige un Pokémon de tu equipo',
    choosing: (name: string) => `${name} está eligiendo`,
    /** Aún está con la escena del cambio anterior. */
    stillTrading: (name: string) => `${name} aún está con el cambio anterior`,
    confirm: 'Aceptar el cambio',
    unconfirm: 'Echarme atrás',
    theyConfirmed: (name: string) => `${name} ha aceptado`,
    waitingYes: (name: string) => `Falta que ${name} acepte`,
    leave: 'Salir',
    /** Qué pasa al aceptar los dos. */
    saves: 'Al aceptar los dos, el juego guarda la partida y no se puede deshacer.',
    preparing: 'Preparando el cambio…',
    trading: (name: string) => `Intercambiando con ${name}`,
    news: {
      saving: 'Guardando antes del intercambio: no cierres el juego',
      notReady: 'El cambio no ha empezado: un juego no estaba listo. No se ha tocado nada',
      unsaved: 'El intercambio está hecho, pero el juego no ha podido guardar. Guarda la partida',
      failed: 'El intercambio se ha interrumpido. Mira tu equipo antes de guardar',
      left: (name: string) => `${name} ha dejado el intercambio`,
      noAnswer: (name: string) => `${name} no ha contestado al intercambio`,
      reject: (name: string) => `${name} no quiere intercambiar ahora`,
      busy: (name: string) => `Ahora mismo, ${name} no puede intercambiar`,
    },
    reasons: {
      incompatible: 'Su juego no puede intercambiar con el tuyo',
      notStarted: 'Aún no has empezado la partida',
      busy: (name: string) => `Ahora mismo, ${name} no puede intercambiar`,
      /** Estos los lee también el resto de la sala: 80 caracteres como mucho (`wire.ts`). */
      trading: 'En un intercambio',
      duo: 'En combate en pareja',
      challenge: 'Ocupado con un reto',
    },
  },
};

export type Texts = typeof es;
