// Interfaces de las funcionalidades (src/ui de cada plugin), por id; la lógica está en ../plugins.ts.
import type { PlacedScreen, UiChannel } from '@ss-link/core';
import { EncounterPanel, EncounterSettingsTab } from '@ss-link/feature-encounter-panel/ui';
import { ExpShare } from '@ss-link/feature-exp-share/ui';
import { BattleSettings, FriendPanel } from '@ss-link/feature-friend-panel/ui';
import { FriendsOnMap, FriendsOnMapOverlay } from '@ss-link/feature-friends-on-map/ui';
import { StatusPanel } from '@ss-link/feature-status-panel/ui';
import type { ComponentType } from 'react';
import { ItemPanel } from '@ss-link/feature-item-panel/ui';
import { WildPanel } from '@ss-link/feature-wild-panel/ui';
import { Repel } from '@ss-link/feature-repel/ui';

export type FeatureUi = ComponentType<{ channel: UiChannel<never> }>;
/** Lo que una funcionalidad dibuja encima del juego (ADR 0048): sabe dónde se ve cada pantalla y cuánto mide el hueco. */
export type OverGameUi = ComponentType<{ channel: UiChannel<never>; screens: PlacedScreen[]; width: number; height: number }>;

export const features: Record<string, FeatureUi> = {
  'status-panel': StatusPanel as FeatureUi,
  'friend-panel': FriendPanel as FeatureUi,
  'encounter-panel': EncounterPanel as FeatureUi,
  'friends-on-map': FriendsOnMap as FeatureUi,
  'wild-panel': WildPanel as FeatureUi,
  'item-panel': ItemPanel as FeatureUi,
};

/**
 * La columna, de arriba abajo, en el orden en que la usa el jugador. La decide la app, no cada funcionalidad: así unas
 * pueden ir dentro de otras sin conocerse. `room` es la sección de la sala, con dentro las de `IN_ROOM`; `chat`, el chat.
 * El rival en combate va arriba del todo y fuera del combate no pinta nada.
 */
export const COLUMN: readonly string[] = ['encounter-panel', 'room', 'friend-panel', 'status-panel', 'wild-panel', 'item-panel', 'chat'];

/** Dentro de la sección de la sala, debajo de la lista de jugadores. */
export const IN_ROOM: readonly string[] = ['friends-on-map'];

/**
 * En la pestaña Juego de la ventana Ajustes. Solo están montadas mientras se ve: lo que se elige lo guarda su lógica,
 * o la propia ventana si es de la interfaz (lo que se ve del rival, `sslink.encounter`).
 */
export const IN_SETTINGS: Record<string, FeatureUi> = {
  'exp-share': ExpShare as FeatureUi,
  'friend-panel': BattleSettings as FeatureUi,
  'encounter-panel': EncounterSettingsTab as FeatureUi,
};

/** En la barra del emulador (ADR 0022), siempre a la vista: lo que se cambia mientras se juega. Solo con un juego cargado que lo tenga. */
export const IN_TOOLBAR: Readonly<Record<string, FeatureUi>> = {
  repel: Repel as FeatureUi,
};

/** Encima del juego, dentro de su hueco (también a pantalla completa), por id: lo que dibujan las funcionalidades (ADR 0048). */
export const OVER_GAME: Readonly<Record<string, OverGameUi>> = {
  'friends-on-map': FriendsOnMapOverlay as OverGameUi,
};
