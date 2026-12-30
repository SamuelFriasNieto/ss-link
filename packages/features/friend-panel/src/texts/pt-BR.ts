import type { Texts } from './es';

const list = (items: readonly string[]) => (items.length < 2 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} e ${items.at(-1)}`);
const pair = (names: readonly string[]) => names.filter(Boolean).join(' e ');

export const ptBR: Texts = {
  accept: 'Aceitar',
  decline: 'Recusar',
  cancel: 'Cancelar',
  noGame: 'Sem jogo',
  someone: 'Seu amigo',
  otherPlayer: 'outro jogador',

  reasons: {
    noGame: 'Nenhum jogo carregado',
    otherGeneration: 'Está jogando outra geração: vocês só podem usar o chat',
    noPanel: 'Não tem o painel de amigos no programa',
    otherFamily: 'Está jogando um jogo de outra série',
    otherWire: (version) => `Usa outro formato de dados de Pokémon (versão ${version ?? 'desconhecida'})`,
    unreadable: 'Enviou dados que o programa não entende',
    nothingYet: 'Ainda não enviou dados',
    noParty: 'A equipe não está disponível',
  },

  friend: {
    fighting: (name) => `Em batalha com ${name}`,
    playing: (game) => `Jogando ${game}`,
    emptyParty: 'Nenhum Pokémon na equipe',
    otherGame: (name) => `${name} está em outro jogo: alguns níveis podem ser diferentes.`,
  },

  duo: {
    ask: 'História em dupla',
    end: 'Desfazer dupla',
    waiting: (name) => `Esperando ${name} responder…`,
    tag: 'sua dupla',
    partner: 'sua dupla',
    absent: (name, why) => `Sua dupla neste save: ${name} · ${why}`,
    otherGeneration: 'está jogando outra geração',
    notInRoom: 'não está na sala',
    goTo: (place) => `Para continuar a história, vá até ${place}, entre e saia de novo.`,
    asking: {
      title: (name) => `Jogar a história em dupla com ${name}?`,
      yes: 'Convidar',
      skip: 'Não mostrar novamente',
    },
    asked: {
      title: 'Jogar a história em dupla?',
      who: (name) => `${name} quer jogar a história com você neste save.`,
    },
    shares: {
      bosses: 'O que cada um ganhar de um chefe vai contar no save do outro.',
      trainers: 'Os treinadores que cada um vencer vão contar no save do outro.',
      forGood: 'Isso não pode ser desfeito: o que você receber fica no seu save quando você salvar o jogo, mesmo que a dupla seja desfeita depois.',
      map: 'Isso não é necessário para vocês se verem no mapa: basta estar na mesma sala.',
    },
    ending: {
      title: (name) => `Desfazer a dupla com ${name}?`,
      keep: 'O que você já tem continua no seu save.',
      no: 'Não',
      yes: 'Desfazer',
    },
    declined: (name) => `${name} não aceitou`,
    taken: (name) => `${name} já tem uma dupla no save`,
    ended: (name) => `${name} desfez a dupla`,
    settingsChanged: (name) => `${name} mudou as configurações da próxima batalha em dupla.`,
    news: (name, bosses, got) =>
      `${name} venceu ${list(bosses)}: ${got.length ? `você recebe ${list(got)}` : 'também conta no seu save'}. Salve o jogo para não perder isso.`,
  },

  battle: {
    unavailable: (why) => `Sem batalhas em dupla. ${why}`,
    partnerWhy: (name, why) => `${name}: ${why}`,
    partnerCannot: (name) => `${name} não pode participar agora.`,
    always: 'Você sempre entra nas batalhas da sua dupla.',
    askFirst: 'Perguntar antes',
    joinWild: 'Entrar nas batalhas selvagens da minha dupla',
    awaits: (name, names) => `${name} está esperando você para enfrentar ${names.join(' e ') || 'um membro da Liga'}.`,
    awaitsMore:
      'Ao chegar lá, vocês lutam lado a lado. Se entrar daqui, você ganha a experiência e o prêmio em dinheiro, mas a sua Liga não avança e, se vocês perderem, você volta ao Centro Pokémon.',
    joinFromHere: 'Entrar daqui',
    asked: {
      title: 'Batalha em dupla!',
      who: (names, partner) => `${names.join(' e ') || 'Um treinador'} ${names.length > 1 ? 'desafiaram' : 'desafiou'} ${partner}.`,
      question: 'Quer entrar? Você leva seus três primeiros Pokémon.',
      always: 'Sempre entrar sem perguntar',
      no: 'Agora não',
      yes: 'Entrar',
    },
    waiting: {
      title: (partner) => `Esperando ${partner}`,
      coming: 'Sua dupla vai entrar na batalha. Começa assim que estiver livre no jogo dela.',
      later: (partner) => `${partner} está a caminho pela Liga: vamos esperar até chegar aqui. Enquanto isso, pode entrar de onde está.`,
      asking: 'Perguntamos à sua dupla se quer entrar na batalha.',
      alone: 'Lutar só',
    },
    learn: {
      title: (pokemon, move) => `${pokemon} quer aprender ${move}`,
      question: 'Mas já sabe quatro golpes. Qual deve esquecer?',
      skip: (move) => `Não aprender ${move}`,
    },
    levels: (name, level) => ` ${name} subiu para o nível ${level}.`,
    gains: (name, points, level) => ` ${name} ganhou ${points} Pontos de Exp.${level === undefined ? '' : ` e subiu para o nível ${level}.`}`,
    lost: (names, wild, ups) => `Vocês perderam contra ${pair(names) || (wild ? 'os Pokémon selvagens' : 'o treinador')}.${ups}`,
    won: (names, prize, ups) => `Vocês venceram ${pair(names) || 'o treinador'}! Você ganha ₽${prize}.${ups} Salve o jogo para não perder isso.`,
    caught: (names) => `Você capturou ${pair(names)}.`,
    save: (news) => `${news} Salve o jogo para não perder isso.`,
    leftGamePlays: (name) => `${name} saiu: o jogo escolhe pelos Pokémon da sua dupla até a batalha acabar.`,
    leftAlone: (name, foes) => `${name} saiu: agora é só você contra ${pair(foes)}.`,
    leftVoid: (name) => `${name} saiu: a batalha não conta, e você continua onde estava.`,
  },

  settings: {
    duo: 'Batalhas em dupla',
    duoMore: (partner) =>
      `Você e ${partner} compartilham estas configurações, mesmo quando só um de vocês está lutando. As mudanças valem a partir da próxima batalha.`,
    solo: 'Batalhas individuais',
    soloMore: 'Para as batalhas contra treinadores. As mudanças valem a partir da próxima batalha.',
    duoLevel: 'Dupla',
    soloLevel: 'Seu nível',
    difficulty: 'Dificuldade',
    difficulties: {
      Normal: 'Os chefes mantêm a equipe deles.',
      Hard: 'Até dois Pokémon a mais por chefe.',
      Harder: 'Cada chefe completa a equipe, se puder.',
    },
    levels: 'Igualar níveis',
    bosses: 'Chefes',
    trainers: 'Treinadores',
    asInGame: 'Como no jogo',
    story: 'História em dupla',
    explain: 'Explicar o que é compartilhado antes de convidar',
    soloLevelsMore:
      'Só os níveis dos adversários sobem. É usado o nível mais alto da sua equipe. O jogo calcula o prêmio em dinheiro pelo nível do último Pokémon do treinador, então você ganha mais nas batalhas individuais.',
    duoLevelsMore:
      'Só os níveis dos adversários sobem. É considerado o nível mais alto entre os Pokémon que cada jogador leva para a batalha, e é usado o menor dos dois.',
  },

  challenge: {
    button: 'Desafiar',
    battle: 'Batalha',
    money: (n) => '₽' + String(n).replace(/(\d)(?=\d{3}$)/, '$1.'),
    title: (name) => `Desafiar ${name}`,
    wager: 'Aposta',
    noWager: 'Sem aposta',
    all: 'Tudo',
    exp: 'Com Pontos de Exp. e EVs',
    double: 'Batalha dupla',
    needTwo: 'Uma batalha dupla precisa de dois Pokémon que possam lutar em cada equipe.',
    send: 'Enviar desafio',
    incoming: (name) => `${name} quer batalhar`,
    outgoing: (name) => `Esperando ${name}`,
    withdraw: 'Cancelar desafio',
    forMoney: (money) => `Por ${money}`,
    withExp: 'Com Pontos de Exp.',
    withoutExp: 'Sem Pontos de Exp.',
    single: 'Batalha simples',
    reasons: {
      pending: 'Já existe um desafio',
      incompatible: 'Jogo incompatível ou ainda sem dados',
      fewPokemon: 'Faltam Pokémon para batalhar',
      badWager: 'Essa aposta não está disponível',
      busy: (name) => `${name} não pode batalhar agora`,
      duo: 'Em uma batalha em dupla',
      fighting: (rival) => `Em batalha com ${rival}`,
      otherChallenge: 'Já está em outro desafio',
    },
  },
};
