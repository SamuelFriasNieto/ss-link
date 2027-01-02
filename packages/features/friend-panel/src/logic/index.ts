// Panel de amigos (fase 2): manda por la sala la posición y el equipo propios cuando cambian, y enseña el equipo de los
// demás jugadores. Desde él se hace también la historia en pareja (ADR 0030 y 0031, `duo/`): el panel no escribe en la
// memoria del juego, pero pide al motor, por `STORY`, que la partida alcance a la de la pareja.
import { type FeaturePlugin, isUnavailable, NETWORK, type RoomPeer, STORAGE, UI_BRIDGE } from '@ss-link/core';
import {
  type BattleOptions,
  DUO_BATTLE,
  PARTY,
  PLAYER_BATTLE,
  FRIEND_INTERACTION,
  type Generation,
  generationOf,
  parseWirePartyMon,
  pokemonFamily,
  POSITION,
  GAME_TEXT,
  LEARNSETS,
  serveLearnset,
  serveNames,
  serveSprites,
  SPRITES,
  STORY,
  TRADE,
  toWirePartyMon,
  WIRE_PARTY_MAX,
  WIRE_PROTOCOL,
  type LearnsetRequest,
  type WirePartyMon,
} from '@ss-link/family-pokemon';
import type { FriendPanelMessage, FriendPanelMsg, FriendView } from '../messages';
import { texts } from '../texts';
import type { Texts } from '../texts/es';
import { Challenges } from './challenge/challenges';
import { CHALLENGE_CHANNEL } from './challenge/wire';
import { DuoBattles } from './duo/battles';
import { Duo } from './duo/duo';
import { Solo } from './duo/solo';
import { isNear } from './duo/near';
import { BATTLE_CHANNEL, DUO_CHANNEL } from './duo/wire';
import { Trades } from './trade/trades';
import { TRADE_CHANNEL } from './trade/wire';
import { FRIEND_STATE_VERSION, parseFriendState, parsePlace, type FriendState } from './state';

export const FRIEND_PANEL_ID = 'friend-panel';
/** Cada cuántos fotogramas se leen posición y equipo (~6 veces por segundo). Solo se mandan si han cambiado. */
const READ_EVERY_FRAMES = 10;
/** Cada cuántos fotogramas mira la pareja la historia de la partida (~2 veces por segundo). */
const DUO_EVERY_FRAMES = 30;
/** En cuál de ellos: así no coincide con los demás paneles (ver `apps/desktop/CLAUDE.md`). */
const DUO_AT = 22;

/** En vez del estado de un amigo, que ha mandado algo que no se entiende. */
const UNREADABLE = Symbol('unreadable');
/** El nombre del sitio de un mapa que se está leyendo de la ROM (#135). */
const ASKING = Symbol('asking');
/** Cuántas lecturas se espera como mucho al nombre del sitio de un mapa nuevo antes de mandar sin él (~1 s). */
const WAIT_PLACE = 6;
/** Desde el menú de hablar, cuánto se espera a que el mapa se suelte antes de pedir el intercambio. */
const ASK_TRADE_FRAMES = 120;

/**
 * Por qué no se puede trabajar con ese jugador, o null si se puede (ADR 0013). Hay un motor por generación (ADR 0008): si el
 * suyo no es `engineId`, el propio, juega a otra. Si falta alguno de los dos, solo se sabe por su equipo.
 */
function incompatibility(peer: RoomPeer, engineId: string | undefined, t: Texts['reasons']): string | null {
  const game = peer.game;
  if (!game) return t.noGame;
  if (game.familyId === pokemonFamily.id && engineId && game.engineId && game.engineId !== engineId) return t.otherGeneration;
  if (!game.features.includes(FRIEND_PANEL_ID)) return t.noPanel;
  if (game.familyId === null || game.familyId !== pokemonFamily.id) return t.otherFamily;
  if (game.familyWire !== WIRE_PROTOCOL) return t.otherWire(game.familyWire);
  return null;
}

/**
 * Si se sabe que juega a otro juego. Su anuncio no trae el juego, pero sí la versión: el id de su juego y el idioma
 * (`soul-silver-es`). Sin versión reconocida, o sin saber cuál es el propio, no se dice nada.
 */
const playsAnother = (peer: RoomPeer, gameId: string | undefined): boolean =>
  !!gameId && !!peer.game?.versionId && peer.game.versionId.replace(/-[^-]+$/, '') !== gameId;

/** Si su equipo es de otra generación: así se sabe de los juegos que ningún motor reconoce. */
const ofAnotherGeneration = ({ party, party3, party5, party6 }: FriendState, mine: Generation): boolean =>
  (mine !== 4 && !!party?.length) || (mine !== 5 && !!party5?.length) || (mine !== 6 && party6 !== undefined) || (mine !== 3 && party3 !== undefined);

export const friendPanelLogic: FeaturePlugin = {
  kind: 'feature',
  id: FRIEND_PANEL_ID,
  name: 'Panel de amigos',
  requires: [], // muestra los motivos en vez de desactivarse
  requiresPorts: [UI_BRIDGE, NETWORK],
  activate(ctx) {
    const { locale } = ctx;
    const t = texts[locale];
    const incompatible = (peer: RoomPeer) => incompatibility(peer, ctx.match?.engineId, t.reasons);
    const ui = ctx.ports.get(UI_BRIDGE)!.channel<FriendPanelMessage>(FRIEND_PANEL_ID);
    const net = ctx.ports.get(NETWORK)!;
    const channel = net.channel(FRIEND_PANEL_ID);
    const duoChannel = net.channel(DUO_CHANNEL);
    const notify = (notice: string) => ui.post({ notice });
    const duo = new Duo({
      locale,
      notify,
      story: () => {
        const story = ctx.capabilities.get(STORY);
        return isUnavailable(story) ? null : story;
      },
      send: (to, msg) => duoChannel.send(to, msg),
      storage: ctx.ports.get(STORAGE) ?? null,
    });
    const battleChannel = net.channel(BATTLE_CHANNEL);
    const supportsWild = () => {
      const duel = ctx.capabilities.get(DUO_BATTLE);
      return !isUnavailable(duel) && !!duel.wildReady;
    };
    const supportsSettings = () => {
      const duel = ctx.capabilities.get(DUO_BATTLE);
      return !isUnavailable(duel) && !!duel.fighterLevel;
    };
    /** Los ajustes propios de los combates a solas (ADR 0047), por partida. Por la sala no viajan. */
    const solo = new Solo(ctx.ports.get(STORAGE) ?? null);
    const supportsSolo = () => {
      const duel = ctx.capabilities.get(DUO_BATTLE);
      return !isUnavailable(duel) && !!duel.soloSettings;
    };
    /** Los que se aplican a solas: con pareja, los suyos; sin ella, los propios; mientras no se sabe, ninguno. */
    const soloSettings = () => (duo.paired === null ? null : duo.paired ? duo.settings : solo.settings);
    let challenges: Challenges | null = null;
    let trades: Trades | null = null;
    const battles = new DuoBattles({
      locale,
      reserved: () => trades?.running || (challenges?.reserved() ?? false),
      settings: () => duo.settings,
      solo: soloSettings,
      duel: () => {
        const duel = ctx.capabilities.get(DUO_BATTLE);
        return isUnavailable(duel) ? null : duel;
      },
      partner: () => duo.partner(),
      send: (to, msg) => battleChannel.send(to, msg),
      always: { get: () => duo.always, set: (on) => (duo.always = on) },
      joinWild: { get: () => duo.joinWild, set: (on) => (duo.joinWild = on) },
      // Para los salvajes en pareja (ADR 0050): con la posición que manda cada uno.
      near: () => {
        const partner = duo.partner();
        const theirs = partner ? received.get(partner.id) : undefined;
        return isNear(mine?.position, theirs && theirs !== UNREADABLE ? theirs.position : null);
      },
      tell: notify,
    });

    const player = ctx.capabilities.get(PLAYER_BATTLE);
    const challengeChannel = net.channel(CHALLENGE_CHANNEL);
    const nameOf = (id: string) => net.peers().find((p) => p.id === id)?.name ?? t.otherPlayer;
    if (!isUnavailable(player)) {
      challenges = new Challenges({
        locale,
        game: player,
        name: nameOf,
        send: (to, msg) => challengeChannel.send(to, msg),
        elsewhere: () => (battles.occupied() ? t.challenge.reasons.duo : trades?.open ? t.trade.reasons.trading : null),
        now: Date.now,
      });
    }
    // Los intercambios (ADR 0082): una sola cosa a la vez con alguien, un reto, un combate en pareja o esto.
    const trade = ctx.capabilities.get(TRADE);
    const tradeChannel = net.channel(TRADE_CHANNEL);
    if (!isUnavailable(trade)) {
      trades = new Trades({
        locale,
        game: trade,
        name: nameOf,
        send: (to, msg) => tradeChannel.send(to, msg),
        elsewhere: () => (battles.occupied() ? t.trade.reasons.duo : challenges?.pending() ? t.trade.reasons.challenge : null),
        tell: notify,
        now: Date.now,
      });
    }
    const noTrades = isUnavailable(trade) ? trade.reason : null;
    /** A quién se le va a pedir desde el menú de hablar, en cuanto el mapa se suelte. */
    let wanted: { id: string; frames: number } | null = null;
    const interaction = ctx.capabilities.get(FRIEND_INTERACTION);
    // También en un juego sin combates entre jugadores: el menú dice por qué.
    const talk = isUnavailable(interaction) ? null : interaction;
    const noBattles = isUnavailable(player) ? player.reason : null;
    let listening = false;
    let editing: string | null = null;
    const dialog = (): FriendPanelMsg['dialog'] => {
      const pending = challenges?.pending();
      if (pending) {
        const { peer, step, options } = pending;
        return { peer, options, token: challenges!.token()!, step: step === 'incoming' || step === 'outgoing' || step === 'fighting' ? step : 'starting' };
      }
      if (talk?.peer)
        return { peer: talk.peer, step: 'menu', ...(noBattles === null ? {} : { reason: noBattles }), ...(noTrades === null ? {} : { noTrades }) };
      if (editing) return { peer: editing, step: 'options' };
      return undefined;
    };
    const meetPeers = (peers: RoomPeer[]) => {
      const players = peers.filter((p) => incompatible(p) === null).map((p) => ({ id: p.id, game: JSON.stringify(p.game) }));
      challenges?.peers(players);
      trades?.peers(players);
    };
    const askTrade = (id: string) => {
      if (!trades || dialog()?.step === 'options') return;
      if (talk?.peer) {
        if (talk.peer === id) wanted = { id, frames: ASK_TRADE_FRAMES };
        talk.cancel();
      } else trades.ask(id);
    };
    const followWanted = () => {
      if (!wanted || !trades) return;
      if (trades.ask(wanted.id)) wanted = null;
      else if (--wanted.frames <= 0) {
        const why = trades.reason(wanted.id);
        wanted = null;
        if (why) notify(why);
      } else return;
      publish();
    };
    const onTrade = (r: Record<string, unknown>) => {
      if (r.t === 'trade-ask' && typeof r.id === 'string') askTrade(r.id);
      if (typeof r.token !== 'string') return;
      if (r.t === 'trade-answer' && typeof r.yes === 'boolean') trades?.answer(r.token, r.yes);
      if (r.t === 'trade-close') trades?.close(r.token);
      if (r.t === 'trade-choose' && (r.slot === null || (typeof r.slot === 'number' && Number.isInteger(r.slot)))) trades?.choose(r.token, r.slot);
      if (r.t === 'trade-confirm' && typeof r.on === 'boolean') trades?.confirm(r.token, r.on);
    };

    let mine: FriendState | null = null;
    let mineJson = '';
    /** Lo último que ha mandado cada jugador (o que no se entendía). */
    const received = new Map<string, FriendState | typeof UNREADABLE>();
    /** Jugadores compatibles que ya tienen nuestro estado (o lo tendrán con el siguiente envío a todos). */
    const greeted = new Set<string>();
    let lastUi = '';

    /**
     * El nombre del sitio de cada mapa en el que se ha estado (#135), de la ROM propia, o null si no lo hay. Se pregunta
     * una vez por mapa; mientras llega la respuesta, `ASKING`.
     */
    const places = new Map<number, string | null | typeof ASKING>();
    const placeOf = (mapId: number): string | null | typeof ASKING => {
      const known = places.get(mapId);
      if (known !== undefined) return known;
      const text = ctx.capabilities.get(GAME_TEXT);
      if (isUnavailable(text) || !text.place) return null;
      places.set(mapId, ASKING);
      text.place(mapId).then(
        (name) => places.set(mapId, parsePlace(name)),
        () => places.delete(mapId),
      );
      return ASKING;
    };
    /** Cuántas lecturas seguidas se ha esperado al nombre de un sitio. */
    let waited = 0;

    /**
     * La posición va para las versiones anteriores de la app, que la enseñan; esta no. Null mientras se espera el nombre
     * del sitio de un mapa nuevo (como mucho `WAIT_PLACE` lecturas): así el amigo no ve desaparecer un momento el sitio.
     */
    const readMine = (): FriendState | null => {
      const positionCap = ctx.capabilities.get(POSITION);
      const partyCap = ctx.capabilities.get(PARTY);
      const position = isUnavailable(positionCap) ? positionCap : positionCap.read();
      const party = isUnavailable(partyCap) ? partyCap : partyCap.read();
      const found = isUnavailable(position) ? null : placeOf(position.mapId);
      if (found === ASKING && waited++ < WAIT_PLACE) return null;
      waited = 0;
      const place = found === ASKING ? null : found;
      // Solo los que pasarían la validación de los demás: uno raro estropearía todo nuestro estado para ellos.
      const mons = isUnavailable(party)
        ? null
        : party.mons
            .slice(0, WIRE_PARTY_MAX)
            .map((m) => parseWirePartyMon(toWirePartyMon(m)))
            .filter((m): m is WirePartyMon => m !== null);
      const gen = mons?.[0]?.generation ?? (mons?.length === 0 && (generation === 3 || generation === 6) ? generation : 4);
      return {
        v: FRIEND_STATE_VERSION,
        position: isUnavailable(position) ? null : { protocol: WIRE_PROTOCOL, world: position.world, mapId: position.mapId, x: position.x, y: position.y },
        party: gen === 4 ? mons : null,
        ...(mons && gen === 3 ? { party3: mons } : {}),
        ...(mons && gen === 5 ? { party5: mons } : {}),
        ...(mons && gen === 6 ? { party6: mons } : {}),
        ...(place === null ? {} : { place }),
      };
    };

    const generation = generationOf(ctx.rom);
    /** Con él solo sirve el chat (#364): lo dice su anuncio o, si le falta el motor, su equipo. */
    const onlyChat = (peer: RoomPeer): boolean => {
      const why = incompatible(peer);
      const got = received.get(peer.id);
      return why === t.reasons.otherGeneration || (why === null && typeof got === 'object' && ofAnotherGeneration(got, generation));
    };
    const view = (peer: RoomPeer): FriendView => {
      const why = incompatible(peer);
      const got = received.get(peer.id);
      if (onlyChat(peer))
        return { id: peer.id, name: peer.name, game: peer.game?.label ?? null, otherGeneration: true, party: { reason: t.reasons.otherGeneration } };
      // El botón de la pareja no espera a su posición ni a su equipo: basta con que su app hable el mismo idioma.
      const pair = why === null ? duo.view(peer.id) : null;
      const another = playsAnother(peer, ctx.match?.gameId);
      const base = {
        ...(challenges ? { challenge: challenges.view(peer.id) } : {}),
        ...(trades ? { trade: { reason: trades.reason(peer.id) } } : {}),
        id: peer.id,
        name: peer.name,
        game: peer.game?.label ?? null,
        ...(another ? { otherGame: true as const } : {}),
        ...(pair ? { duo: pair } : {}),
      };
      const reason = why ?? (received.has(peer.id) ? null : t.reasons.nothingYet);
      if (reason !== null || got === undefined) return { ...base, party: { reason: reason! } };
      if (got === UNREADABLE) return { ...base, party: { reason: t.reasons.unreadable } };
      return {
        ...base,
        ...(got.place ? { place: got.place } : {}),
        party: got.party6 ?? got.party5 ?? got.party3 ?? got.party ?? { reason: t.reasons.noParty },
      };
    };

    /** Avisa a la interfaz, solo si algo ha cambiado. */
    const publish = () => {
      // Un diálogo con quien se ha ido, o ya solo tiene el chat, no se queda abierto: no dejaría retar a otro.
      const canMeet = (id: string) => net.peers().some((p) => p.id === id && !onlyChat(p));
      if (editing && !canMeet(editing)) editing = null;
      if (talk?.peer && !canMeet(talk.peer)) talk.cancel();
      const battle = battles.panel();
      const awaits = battles.awaits();
      const pair = duo.panel();
      if (pair.partner && supportsSettings()) pair.partner.settings = duo.settings;
      if (pair.partner && !supportsWild()) pair.partner.noWild = true;
      const partnerNoBattles = pair.partner?.here ? battles.reason() : null;
      const panel = {
        ...pair,
        ...(pair.partner && partnerNoBattles ? { partner: { ...pair.partner, noBattles: partnerNoBattles } } : {}),
        ...(battle ? { battle } : {}),
        ...(awaits ? { awaits } : {}),
      };
      const own = duo.paired === false && supportsSolo() ? solo.settings : null;
      const current = dialog();
      const trading = trades?.panel();
      const msg: FriendPanelMsg = {
        ...(current ? { dialog: current } : {}),
        ...(trading ? { trade: trading } : {}),
        friends: net.peers().map(view),
        ...(panel.asked || panel.partner || panel.pending || battle || awaits ? { duo: panel } : {}),
        ...(own ? { solo: own } : {}),
      };
      const json = JSON.stringify(msg);
      if (json === lastUi) return;
      lastUi = json;
      ui.post(msg);
    };

    const sendNames = () => void serveNames(ctx.capabilities.get(GAME_TEXT), (n) => ui.post(n));
    const subs = [
      net.onPeers((peers) => {
        meetPeers(peers);
        const ids = new Set(peers.map((p) => p.id));
        for (const id of [...received.keys()]) if (!ids.has(id)) received.delete(id);
        for (const peer of peers) {
          if (incompatible(peer) !== null) {
            greeted.delete(peer.id); // si luego carga un juego compatible, se le vuelve a mandar
            received.delete(peer.id); // y no se enseñan sus datos viejos con su juego nuevo
            continue;
          }
          if (greeted.has(peer.id)) continue;
          greeted.add(peer.id);
          if (mine) channel.send(peer.id, mine);
        }
        for (const id of [...greeted]) if (!ids.has(id)) greeted.delete(id);
        duo.peers(peers.filter((p) => incompatible(p) === null).map(({ id, name }) => ({ id, name })));
        publish();
      }),
      ui.on((m) => {
        if (typeof m !== 'object' || m === null || !('t' in m)) return;
        const r = m as Record<string, unknown>;
        if (typeof r.t === 'string' && r.t.startsWith('challenge-')) {
          const d = dialog();
          if (
            r.t === 'challenge-open' &&
            challenges &&
            typeof r.id === 'string' &&
            net.peers().some((p) => p.id === r.id) &&
            (!d || (d.step === 'menu' && d.peer === r.id))
          ) {
            if (talk?.peer) talk.cancel();
            editing = r.id;
          } else if (r.t === 'challenge-close' && d?.peer === r.id && d) {
            if (d.step === 'menu') talk?.cancel();
            if (d.step === 'options') editing = null;
            if (d.step === 'outgoing' && d.token === r.token) challenges?.cancel();
          } else if (r.t === 'challenge-send' && editing && editing === r.id && d?.step === 'options') {
            if (challenges?.offer(editing, r.options as BattleOptions)) editing = null;
          } else if (r.t === 'challenge-answer' && d?.step === 'incoming' && d.token === r.token && typeof r.yes === 'boolean') {
            challenges?.answer(r.yes);
          }
          publish();
        } else if (typeof r.t === 'string' && r.t.startsWith('trade-')) {
          onTrade(r);
          publish();
        } else if (r.t === 'ready') {
          lastUi = ''; // la interfaz acaba de montarse: el estado actual, aunque no haya cambiado
          publish();
        } else if (r.t === 'duo-ask' && typeof r.id === 'string') duo.ask(r.id);
        else if (r.t === 'duo-cancel') duo.cancel();
        else if (r.t === 'duo-answer' && typeof r.yes === 'boolean') duo.answer(r.yes);
        else if (r.t === 'duo-settings' && supportsSettings()) duo.configure(r.settings);
        else if (r.t === 'solo-settings' && supportsSolo()) solo.configure(r.settings);
        else if (r.t === 'duo-end') duo.end();
        else if (r.t === 'battle-answer' && typeof r.yes === 'boolean') battles.answer(r.yes, r.always === true);
        else if (r.t === 'battle-ask-first') duo.always = false;
        else if (r.t === 'wild-join' && typeof r.on === 'boolean') duo.joinWild = r.on;
        else if (r.t === 'battle-alone') battles.alone();
        else if (r.t === 'battle-join-now') battles.joinNow();
        else if (r.t === 'battle-learn' && (r.instead === null || (typeof r.instead === 'number' && [0, 1, 2, 3].includes(r.instead))))
          battles.learn(r.instead);
        // También los del equipo de un amigo salen de la ROM propia: por la sala no viaja ningún dibujo (ADR 0035).
        else if (r.t === 'sprites') void serveSprites(ctx.capabilities.get(SPRITES), r.looks, (s) => ui.post(s));
        // Los nombres del equipo de un amigo también salen de tu ROM (ADR 0042): por la sala no viaja ninguno.
        else if (r.t === 'names') sendNames();
        // Y lo que aprende cada uno (ADR 0066): si su juego es otro, `otherGame` lo dice.
        else if (r.t === 'learnset' && !('moves' in r)) void serveLearnset(ctx.capabilities.get(LEARNSETS), r as unknown as LearnsetRequest, (l) => ui.post(l));
      }),
      duoChannel.on((from, msg) => duo.receive(from, msg)),
      duo.onChange(publish),
      solo.onChange(publish),
      challengeChannel.on((from, msg) => {
        challenges?.receive(from, msg);
        if (challenges?.pending()) editing = null;
        publish();
      }),
      tradeChannel.on((from, msg) => {
        trades?.receive(from, msg);
        if (trades?.open) editing = null;
        publish();
      }),
      battleChannel.on((from, msg) => battles.receive(from, msg)),
      battles.onChange(publish),
      channel.on((from, msg) => {
        // Lo de otra generación no se guarda: si vuelve a un juego de esta, no debe salir su equipo del otro.
        if (net.peers().some((p) => p.id === from && incompatible(p) === t.reasons.otherGeneration)) return;
        received.set(from, parseFriendState(msg) ?? UNREADABLE);
        publish();
      }),
      ctx.events.on('frame', (n) => {
        challenges?.frame();
        followWanted();
        trades?.frame();
        battles.frame(); // el juego de un combate en pareja avanza con esto: en todos los fotogramas
        if (n % DUO_EVERY_FRAMES === DUO_AT) {
          duo.tick();
          solo.follow(duo.run);
        }
        if (n % READ_EVERY_FRAMES !== 0) return;
        if ((challenges || talk || trades) && net.peers().length) {
          if (talk && !listening) listening = talk.listen();
          if (talk?.peer && (challenges?.pending() || trades?.open)) talk.cancel();
          publish();
        }
        const next = readMine();
        if (!next) return;
        const json = JSON.stringify(next);
        if (json === mineJson) return;
        mine = next;
        mineJson = json;
        channel.send('*', next);
      }),
    ];
    publish();
    // Sin que se los pidan, para que un cambio de ROM renueve los de la ventana (si aún no escucha, los pide al montarse).
    sendNames();
    meetPeers(net.peers());
    return {
      dispose() {
        talk?.cancel();
        challenges?.dispose();
        trades?.dispose();
        subs.forEach((s) => s.dispose());
      },
    };
  },
};
