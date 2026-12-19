// Interfaces de las funcionalidades (src/ui de cada plugin), por id; la lógica está en ../plugins.ts.
import type { UiChannel } from '@ss-link/core';
import { EncounterPanel } from '@ss-link/feature-encounter-panel/ui';
import { ExpShare } from '@ss-link/feature-exp-share/ui';
import { BattleSettings, FriendPanel } from '@ss-link/feature-friend-panel/ui';
import { FriendsOnMap } from '@ss-link/feature-friends-on-map/ui';
import { StatusPanel } from '@ss-link/feature-status-panel/ui';
import type { ComponentType } from 'react';

export type FeatureUi = ComponentType<{ channel: UiChannel<never> }>;

export const features: Record<string, FeatureUi> = {
  'status-panel': StatusPanel as FeatureUi,
  'friend-panel': FriendPanel as FeatureUi,
  'encounter-panel': EncounterPanel as FeatureUi,
  'friends-on-map': FriendsOnMap as FeatureUi,
};

/**
 * La columna, de arriba abajo, en el orden en que la usa el jugador. La decide la app, no cada funcionalidad: así unas
 * pueden ir dentro de otras sin conocerse. `room` es la sección de la sala, con dentro las de `IN_ROOM`; `chat`, el chat.
 * El rival en combate va arriba del todo y fuera del combate no pinta nada.
 */
export const COLUMN: readonly string[] = ['encounter-panel', 'room', 'friend-panel', 'status-panel', 'chat'];

/** Dentro de la sección de la sala, debajo de la lista de jugadores. */
export const IN_ROOM: readonly string[] = ['friends-on-map'];

/** En la pestaña Juego de la ventana Ajustes. Solo están montadas mientras se ve: lo que se elige lo guarda su lógica. */
export const IN_SETTINGS: Record<string, FeatureUi> = {
  'exp-share': ExpShare as FeatureUi,
  'friend-panel': BattleSettings as FeatureUi,
};
