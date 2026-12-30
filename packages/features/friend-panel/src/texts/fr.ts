import type { Texts } from './es';

const list = (items: readonly string[]) => (items.length < 2 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} et ${items.at(-1)}`);
const pair = (names: readonly string[]) => names.filter(Boolean).join(' et ');
/** La historia le pone «la» a la medalla en todos los idiomas (`grant`, en la familia), y en francés es «le». */
const gift = (got: string) => got.replace(/^la (?=Badge )/, 'le ');

export const fr: Texts = {
  accept: 'Accepter',
  decline: 'Refuser',
  cancel: 'Annuler',
  noGame: 'Aucun jeu',
  someone: 'Votre ami',
  otherPlayer: 'un autre joueur',

  reasons: {
    noGame: 'Aucun jeu chargé',
    otherGeneration: 'Joue à une autre génération : vous ne pouvez que discuter',
    noPanel: "Son app n'a pas le panneau des amis",
    otherFamily: "Joue à un jeu d'une autre série",
    otherWire: (version) => `Son app utilise un autre format de données Pokémon (version ${version ?? 'inconnue'})`,
    unreadable: 'A envoyé des données incompréhensibles',
    nothingYet: "N'a pas encore envoyé de données",
    noParty: "Son équipe n'est pas disponible",
  },

  friend: {
    fighting: (name) => `En combat contre ${name}`,
    playing: (game) => `Joue à ${game}`,
    emptyParty: "Aucun Pokémon dans l'équipe",
    otherGame: (name) => `${name} joue à un autre jeu : certains niveaux peuvent être différents.`,
  },

  duo: {
    ask: 'Histoire à deux',
    end: "Arrêter l'histoire à deux",
    waiting: (name) => `${name} n'a pas encore répondu…`,
    tag: 'votre partenaire',
    partner: 'votre partenaire',
    absent: (name, why) => `Votre partenaire dans cette sauvegarde : ${name} · ${why}`,
    otherGeneration: 'joue à une autre génération',
    notInRoom: "n'est pas dans le salon",
    goTo: (place) => `Pour continuer l'histoire, entrez dans ${place} puis ressortez.`,
    asking: {
      title: (name) => `Faire l'histoire à deux avec ${name} ?`,
      yes: 'Demander',
      skip: 'Ne plus afficher ce message',
    },
    asked: {
      title: "Faire l'histoire à deux ?",
      who: (name) => `${name} veut faire l'histoire avec vous dans cette sauvegarde.`,
    },
    shares: {
      bosses: "Ce que chacun gagne contre un boss comptera dans la sauvegarde de l'autre.",
      trainers: "Les Dresseurs vaincus par chacun compteront dans la sauvegarde de l'autre.",
      forGood: "C'est définitif : ce que vous recevez reste dans votre partie une fois que vous avez sauvegardé, même si l'histoire à deux s'arrête ensuite.",
      map: "Pour se voir sur la carte, ce n'est pas nécessaire : il suffit d'être dans le même salon.",
    },
    ending: {
      title: (name) => `Arrêter l'histoire à deux avec ${name} ?`,
      keep: 'Ce que vous avez déjà reste dans votre sauvegarde.',
      no: 'Non',
      yes: 'Arrêter',
    },
    declined: (name) => `${name} n'a pas accepté`,
    taken: (name) => `${name} a déjà un partenaire dans sa sauvegarde`,
    ended: (name) => `${name} a arrêté l'histoire à deux`,
    settingsChanged: (name) => `${name} a changé les paramètres du prochain combat à deux.`,
    news: (name, bosses, got) =>
      `${name} a vaincu ${list(bosses)} : ${got.length ? `vous obtenez ${list(got.map(gift))}` : 'cela compte aussi dans votre partie'}. Sauvegardez dans le jeu pour ne rien perdre.`,
  },

  battle: {
    unavailable: (why) => `Pas de combats à deux. ${why}`,
    partnerWhy: (name, why) => `${name} : ${why}`,
    partnerCannot: (name) => `${name} ne peut pas pour le moment.`,
    always: 'Vous rejoignez toujours ses combats.',
    askFirst: "Me demander d'abord",
    joinWild: 'Rejoindre mon partenaire contre les Pokémon sauvages',
    awaits: (name, names) => `${name} vous attend devant ${names.join(' et ') || 'un membre de la Ligue'}.`,
    awaitsMore:
      "Une fois sur place, vous combattez à ses côtés. Si vous rejoignez le combat à distance, vous gagnez l'expérience et l'argent, mais vous n'avancez pas dans la Ligue, et en cas de défaite, vous retournez au Centre Pokémon.",
    joinFromHere: 'Rejoindre à distance',
    asked: {
      title: 'Combat à deux !',
      who: (names, partner) => `${names.join(' et ') || 'Un Dresseur'} ${names.length > 1 ? 'défient' : 'défie'} ${partner}.`,
      question: 'Voulez-vous rejoindre le combat ? Vos trois premiers Pokémon y participeront.',
      always: 'Toujours rejoindre sans demander',
      no: 'Pas maintenant',
      yes: 'Rejoindre',
    },
    waiting: {
      title: () => 'En attente de votre partenaire',
      coming: 'Votre partenaire rejoint le combat, qui commencera dès que son jeu le permettra.',
      later: (partner) =>
        `${partner} avance encore dans la Ligue : le combat attend son arrivée. D'ici là, votre partenaire peut aussi le rejoindre à distance.`,
      asking: 'Une demande lui a été envoyée pour rejoindre le combat.',
      alone: 'Combattre en solitaire',
    },
    learn: {
      title: (pokemon, move) => `${pokemon} veut apprendre ${move}`,
      question: 'Mais il connaît déjà quatre capacités. Laquelle doit-il oublier ?',
      skip: (move) => `Ne pas apprendre ${move}`,
    },
    levels: (name, level) => ` ${name} monte au niveau ${level}.`,
    gains: (name, points, level) =>
      ` ${name} gagne ${points} ${points < 2 ? 'Point' : 'Points'} d'Exp.${level === undefined ? '' : ` et monte au niveau ${level}.`}`,
    lost: (names, wild, ups) => `Vous avez perdu contre ${pair(names) || (wild ? 'les Pokémon sauvages' : 'le Dresseur')}.${ups}`,
    won: (names, prize, ups) => `Vous avez vaincu ${pair(names) || 'le Dresseur'} ! Vous gagnez ${prize} ₽.${ups} Sauvegardez dans le jeu pour ne rien perdre.`,
    caught: (names) => `Vous avez capturé ${pair(names)}.`,
    save: (news) => `${news} Sauvegardez dans le jeu pour ne rien perdre.`,
    leftGamePlays: (name) => `${name} n'est plus là : le jeu choisit pour ses Pokémon jusqu'à la fin du combat.`,
    leftAlone: (name, foes) => `${name} n'est plus là : vous combattez ${pair(foes)} en solitaire.`,
    leftVoid: (name) => `${name} n'est plus là : le combat ne compte pas, et vous restez où vous étiez.`,
  },

  settings: {
    duo: 'Combats à deux',
    duoMore: (partner) =>
      `${partner} et vous partagez ces paramètres, même pour les combats en solitaire. Les changements s'appliquent dès le prochain combat.`,
    solo: 'Combats en solitaire',
    soloMore: "Pour les combats contre des Dresseurs. Les changements s'appliquent dès le prochain combat.",
    duoLevel: 'Niveau du duo',
    soloLevel: 'Votre niveau',
    difficulty: 'Difficulté',
    difficulties: {
      Normal: 'Les boss gardent leur équipe.',
      Hard: "Jusqu'à deux Pokémon de plus par boss.",
      Harder: 'Chaque boss complète son équipe si possible.',
    },
    levels: 'Égaliser les niveaux',
    bosses: 'Boss',
    trainers: 'Dresseurs',
    asInGame: 'Comme dans le jeu',
    story: 'Histoire à deux',
    explain: 'Expliquer ce qui est partagé avant de demander',
    soloLevelsMore:
      "Seuls les niveaux de l'adversaire augmentent. Le niveau le plus haut de votre équipe sert de référence. Comme le jeu calcule la récompense selon le niveau du dernier Pokémon du Dresseur, vous gagnez plus d'argent en solitaire.",
    duoLevelsMore:
      "Seuls les niveaux de l'adversaire augmentent. Pour chaque joueur, le niveau le plus haut parmi les Pokémon amenés au combat est retenu ; le plus bas des deux sert de référence.",
  },

  challenge: {
    button: 'Défier',
    battle: 'Combat',
    money: (n) => String(n).replace(/(\d)(?=\d{3}$)/, '$1 ') + ' ₽',
    title: (name) => `Défier ${name}`,
    wager: 'Mise',
    noWager: 'Sans mise',
    all: 'Tout',
    exp: "Avec Points d'Exp. et EV",
    double: 'Combat Duo',
    needTwo: 'Pour un Combat Duo, chaque équipe doit avoir deux Pokémon en état de combattre.',
    send: 'Envoyer le défi',
    incoming: (name) => `${name} veut combattre`,
    outgoing: (name) => `${name} n'a pas encore répondu`,
    withdraw: 'Annuler le défi',
    forMoney: (money) => `Pour ${money}`,
    withExp: "Avec Points d'Exp.",
    withoutExp: "Sans Points d'Exp.",
    single: 'Combat Solo',
    reasons: {
      pending: 'Il y a déjà un défi',
      incompatible: 'Jeu incompatible, ou données pas encore reçues',
      fewPokemon: 'Pas assez de Pokémon pour combattre',
      badWager: "Cette mise n'est pas disponible",
      busy: (name) => `${name} ne peut pas combattre pour le moment`,
      duo: 'En combat à deux',
      fighting: (rival) => `En combat contre ${rival}`,
      otherChallenge: 'A déjà un autre défi en cours',
    },
  },
};
