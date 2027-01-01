import type {
  BattleOptions,
  DuoSettings,
  LearnsetMsg,
  LearnsetRequest,
  NamesMsg,
  NamesRequest,
  PartyMon,
  SpriteMsg,
  SpriteRequest,
  WirePartyMon,
} from '@ss-link/family-pokemon';

/** Un jugador de la sala, como lo muestra el panel. Todo lo que viene de él (nombre, juego, motes) va como texto. */
export interface FriendView {
  id: string;
  name: string;
  /** Lo que juega (el `label` de su anuncio), o null sin juego. */
  game: string | null;
  /** Si se sabe que su juego no es el tuyo: lo que aprenden sus Pokémon sale de tu ROM y puede no coincidir (ADR 0066). */
  otherGame?: true;
  /** Juega a otra generación: solo se enseñan su nombre, su juego y el aviso, que va en `party` (#364). */
  otherGeneration?: true;
  /** El sitio donde está, como lo escribe su juego (#135). Sin esto, no se sabe: no se enseña. */
  place?: string;
  /** Su equipo, o el motivo de no tenerlo. */
  party: WirePartyMon[] | { reason: string };
  /** La pareja con él (ADR 0030). Sin esto, no hay botón: no puede emparejarse contigo. */
  duo?: DuoView;
  challenge?: { reason: string | null; max: number; double: boolean };
  /** Pedirle un intercambio (ADR 0082). Sin esto, tu juego no los tiene. */
  trade?: { reason: string | null };
}

/** La pareja vista desde la línea de un amigo. `none`: se le puede pedir. */
export type DuoView = { state: 'none' } | { state: 'asking' } | { state: 'partner' };

/** La pareja vista desde el panel entero. */
export interface DuoPanel {
  /** Quién te está pidiendo ser tu pareja ahora mismo: la ventana lo pregunta con un diálogo. */
  asked: { id: string; name: string } | null;
  /**
   * Tu pareja en esta partida, si está en la sala. `noBattles`: por qué no os
   * podéis unir a los combates del otro, si es por algo que dura (ADR 0038). `noWild`: el motor aún no hace salvajes en
   * pareja con tu juego, así que no se ofrece unirse a los salvajes.
   */
  partner: { name: string; here: boolean; always?: boolean; settings?: DuoSettings; noBattles?: string; joinWild?: boolean; noWild?: true } | null;
  /**
   * Los sitios en los que hay que entrar y volver a salir para que siga la historia, si algo recibido espera allí
   * (`Story.pending`). Puede haberlos sin pareja.
   */
  pending?: string[];
  /** Lo que hay que decidir de un combate en pareja (ADR 0038), o la espera. */
  battle?: DuoBattlePanel;
  /**
   * Tu pareja te espera ante un miembro de la Liga que aún tienes por delante (ADR 0057): se enseña en el panel, sin diálogo,
   * para que puedas seguir jugando. `join`: tu juego está libre y puedes unirte ya desde donde estás.
   */
  awaits?: { names: string[]; join: boolean };
}

export type DuoBattlePanel =
  /** A tu pareja la ha retado un entrenador: ¿te unes? */
  | { state: 'asked'; names: string[] }
  /**
   * Te han retado a ti. `coming`: ha dicho que sí, y falta que su mapa quede libre. `later`: viene por la Liga, y se la espera
   * sin límite hasta que llegue a ese miembro (ADR 0057).
   */
  | { state: 'waiting'; coming: boolean; later?: true }
  /** Un Pokémon quiere aprender un movimiento y ya tiene cuatro. Los movimientos van por su número. */
  | { state: 'move'; pokemon: string; move: number; knows: number[] };

/** El intercambio abierto, o su petición (ADR 0082). `token`: a cuál se contesta. */
export type TradePanel = { peer: string; token: string } &
  /** `preparing`: los dos juegos se están parando. `trading`: en marcha, sin diálogo, para que las teclas lleguen al juego. */
  (
    | { step: 'incoming' | 'outgoing' | 'preparing' | 'trading' }
    | {
        step: 'choosing';
        /** Tu equipo, con el motivo de los que no se pueden dar. */
        party: { mon: PartyMon; blocked: string | null }[];
        /** El hueco que ofreces. */
        chosen: number | null;
        /** Lo que ofrece. `refused`: por qué no lo puedes recibir. */
        theirs: { mon: PartyMon; refused: string | null } | null;
        confirmed: boolean;
        theyConfirmed: boolean;
        /** Su juego aún está con el cambio anterior. */
        waiting: boolean;
        /** Por qué tu juego no puede ahora. */
        busy: string | null;
      }
  );

/** Lo que la lógica (motor) envía a la interfaz (ventana). */
export interface FriendPanelMsg {
  friends: FriendView[];
  dialog?:
    /** `reason`: por qué tu juego no ofrece combates entre jugadores, si no los ofrece. */
    | { peer: string; step: 'menu'; reason?: string; /** Por qué tu juego no tiene intercambios, si no los tiene. */ noTrades?: string }
    | { peer: string; step: 'options' }
    | { peer: string; step: 'incoming' | 'outgoing' | 'starting' | 'fighting'; options: BattleOptions; token: string };
  trade?: TradePanel;
  /** Solo si hay algo que enseñar: una pregunta, una pareja o un sitio al que ir. */
  duo?: DuoPanel;
  /**
   * Los ajustes propios de los combates a solas (ADR 0047): solo sin pareja, con una partida y con un motor que los
   * aplique. Con pareja valen los suyos, y estos se conservan sin enseñarse.
   */
  solo?: DuoSettings;
}

/**
 * Lo que la interfaz pide a la lógica. `ready`: se acaba de montar y quiere el estado actual (el primer mensaje de la
 * lógica sale antes de que la ventana monte el panel, y el canal no guarda nada para quien escucha tarde).
 */
export type FriendPanelRequest =
  | { t: 'ready' }
  | { t: 'challenge-open' | 'challenge-close'; id: string; token?: string }
  | { t: 'challenge-send'; id: string; options: BattleOptions }
  | { t: 'challenge-answer'; token: string; yes: boolean }
  /** Pedir un intercambio, contestar, irse, elegir qué se ofrece y decir que sí a los dos Pokémon que se ven (o echarse atrás). */
  | { t: 'trade-ask'; id: string }
  | { t: 'trade-answer'; token: string; yes: boolean }
  | { t: 'trade-close'; token: string }
  | { t: 'trade-choose'; token: string; slot: number | null }
  | { t: 'trade-confirm'; token: string; on: boolean }
  /** Pedir a un amigo ser su pareja, retirar la petición, contestar a la de otro o deshacer la pareja. */
  | { t: 'duo-ask'; id: string }
  | { t: 'duo-cancel' }
  | { t: 'duo-answer'; yes: boolean }
  | { t: 'duo-end' }
  /** Ajustes compartidos para los siguientes combates. */
  | { t: 'duo-settings'; settings: DuoSettings }
  /** Ajustes propios para los siguientes combates a solas. */
  | { t: 'solo-settings'; settings: DuoSettings }
  /** Unirse o no al combate de la pareja, y si hacerlo siempre sin preguntar. */
  | { t: 'battle-answer'; yes: boolean; always: boolean }
  /** Volver a preguntar antes de unirse. */
  | { t: 'battle-ask-first' }
  /** «Unirme a los salvajes de mi pareja» (ADR 0050). */
  | { t: 'wild-join'; on: boolean }
  /** No esperar a la pareja: pelear a solas. */
  | { t: 'battle-alone' }
  /** «Unirme desde aquí»: al combate de la pareja que te espera ante un miembro de la Liga, sin que avance tu Liga. */
  | { t: 'battle-join-now' }
  /** Qué movimiento olvida (0 a 3), o null para no aprender el nuevo. */
  | { t: 'battle-learn'; instead: number | null };

/** Algo que contar un momento: la app lo enseña como notificación sobre el juego. No forma parte del estado del panel. */
export interface NoticeMsg {
  notice: string;
}

/** Todo lo que va por el canal, en los dos sentidos, con los sprites (ADR 0035) y lo que aprende cada Pokémon (ADR 0066), que pide la interfaz. */
export type FriendPanelMessage =
  | FriendPanelMsg
  | NoticeMsg
  | FriendPanelRequest
  | SpriteMsg
  | SpriteRequest
  | NamesMsg
  | NamesRequest
  | LearnsetMsg
  | LearnsetRequest;
