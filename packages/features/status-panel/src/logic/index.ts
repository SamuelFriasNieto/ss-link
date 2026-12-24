import { type FeaturePlugin, isUnavailable, UI_BRIDGE } from '@ss-link/core';
import { BATTLE, GAME_TEXT, LEARNSETS, PARTY, PARTY_CARE, serveLearnset, serveNames, serveSprites, SPRITES } from '@ss-link/family-pokemon';
import type { HealResultMsg, StatusMsg, StatusPanelMessage } from '../messages';

export const STATUS_PANEL_ID = 'status-panel';
const REFRESH_EVERY_FRAMES = 6;
/** Lecturas seguidas sin combate tras las que se da por acabado y se vuelve al equipo de la partida. */
const BATTLE_MISSES = 3;
/** Lo que se espera a que el juego cure (unos 5 s): si la app lo tiene ocupado más, se dice. */
const HEAL_TIMEOUT_FRAMES = 300;

/** Cómo se cuenta el resultado de la cura. Que ya estuviera sano no es un fallo. */
const HEAL_NOTICE: Record<HealResultMsg['result'], { notice: string; failed?: true }> = {
  healed: { notice: '¡Tu equipo está como nuevo!' },
  healthy: { notice: 'Tu equipo ya está en plena forma' },
  battle: { notice: 'No se puede curar durante un combate', failed: true },
  'not-on-field': { notice: 'Sal al mapa para curar', failed: true },
  timeout: { notice: 'El juego no ha respondido: prueba otra vez', failed: true },
  unsupported: { notice: 'Este juego no sabe curar', failed: true },
};

/**
 * «Tu equipo»: cada 6 fotogramas lee el equipo y lo envía a su interfaz, o el motivo si no está; y los sprites y los
 * nombres del juego (ADR 0042) que pide ella, y lo que aprende un Pokémon (ADR 0066). En combate, si `BATTLE` da tu bando, el equipo de combate (#127). Con
 * `PARTY_CARE` (ADR 0063), si se puede curar el equipo; al pedirlo la interfaz, lo pide al juego en cada fotograma hasta
 * que empieza, y avisa cuando lo ha hecho, si no se puede o si no llega a hacerlo.
 */
export const statusPanelLogic: FeaturePlugin = {
  kind: 'feature',
  id: STATUS_PANEL_ID,
  name: 'Tu equipo',
  requires: [], // muestra los motivos en vez de desactivarse
  requiresPorts: [UI_BRIDGE],
  activate(ctx) {
    const channel = ctx.ports.get(UI_BRIDGE)!.channel<StatusPanelMessage>(STATUS_PANEL_ID);
    /** El último equipo de combate enviado, y cuántas lecturas seguidas lleva sin combate. */
    let fighting: StatusMsg | null = null;
    let misses = 0;
    const read = (): StatusMsg => {
      // En combate, tu bando: el juego lucha con su copia del equipo y solo la vuelca a la partida al acabar (#127).
      const battleCap = ctx.capabilities.get(BATTLE);
      const battle = isUnavailable(battleCap) ? battleCap : battleCap.read();
      if (!isUnavailable(battle) && battle.player) {
        misses = 0;
        fighting = { party: { mons: battle.player.mons, source: battle.source, active: battle.player.active } };
        return fighting;
      }
      // Un Pokémon del rival a medio descifrar tira alguna lectura suelta del combate: como `Seen` en `encounter-panel`,
      // solo se vuelve a `PARTY` tras varias seguidas sin combate.
      if (fighting && ++misses < BATTLE_MISSES) return fighting;
      fighting = null;
      const partyCap = ctx.capabilities.get(PARTY);
      const party = isUnavailable(partyCap) ? partyCap : partyCap.read();
      return { party: isUnavailable(party) ? { reason: party.reason } : party };
    };
    /** La cura pedida: desde qué fotograma y si el juego ya la ha empezado. */
    let heal: { since: number; started: boolean } | null = null;
    const healStep = (frame: number) => {
      const care = ctx.capabilities.get(PARTY_CARE);
      if (!heal || isUnavailable(care)) return void (heal = null);
      const done = (result: HealResultMsg['result']) => {
        heal = null;
        channel.post({ t: 'heal-result', result, ...HEAL_NOTICE[result] });
      };
      if (heal.started) {
        if (!care.healing()) done('healed');
      } else {
        const answer = care.heal();
        if (answer === 'started') heal.started = true;
        else if (answer !== 'busy') return done(answer);
      }
      if (heal && frame - heal.since >= HEAL_TIMEOUT_FRAMES) done('timeout');
    };
    let frameNow = 0;
    const withCare = (msg: StatusMsg): StatusMsg => {
      const care = ctx.capabilities.get(PARTY_CARE);
      return isUnavailable(care) ? msg : { ...msg, care: care.blocked() };
    };
    const sendNames = () => void serveNames(ctx.capabilities.get(GAME_TEXT), (n) => channel.post(n));
    const subs = [
      channel.on((m) => {
        if (typeof m !== 'object' || m === null || !('t' in m)) return;
        if (m.t === 'sprites') void serveSprites(ctx.capabilities.get(SPRITES), m.looks, (s) => channel.post(s));
        else if (m.t === 'names') sendNames();
        else if (m.t === 'learnset' && !('moves' in m)) void serveLearnset(ctx.capabilities.get(LEARNSETS), m, (l) => channel.post(l));
        else if (m.t === 'heal') heal ??= { since: frameNow, started: false };
      }),
      ctx.events.on('frame', (n) => {
        frameNow = n;
        healStep(n);
        if (n % REFRESH_EVERY_FRAMES === 0) channel.post(withCare(read()));
      }),
    ];
    // Sin que se los pidan, para que un cambio de ROM renueve los de la ventana; si aún no escucha, no pasa nada: los pide al montarse.
    sendNames();
    return { dispose: () => subs.forEach((s) => s.dispose()) };
  },
};
