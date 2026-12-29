// Interfaces de las funcionalidades (src/ui de cada plugin), por id; la lógica está en ../plugins.ts.
import type { Locale, PlacedScreen, UiChannel } from '@ss-link/core';
import { EncounterPanel, EncounterSettingsTab } from '@ss-link/feature-encounter-panel/ui';
import { ExpShare } from '@ss-link/feature-exp-share/ui';
import { BattleSettings, FriendPanel, type FriendPanelProps } from '@ss-link/feature-friend-panel/ui';
import { FollowButton, FriendsOnMapOverlay } from '@ss-link/feature-friends-on-map/ui';
import { freeIn, StatusPanel, teamIn } from '@ss-link/feature-status-panel/ui';
import type { Shows } from '@ss-link/family-pokemon/ui';
import type { ComponentType } from 'react';
import { ItemPanel } from '@ss-link/feature-item-panel/ui';
import { placeIn, WildPanel } from '@ss-link/feature-wild-panel/ui';
import { Repel } from '@ss-link/feature-repel/ui';
import { RematchQuestion, RematchSetting } from '@ss-link/feature-rematch/ui';
import { InstantText } from '@ss-link/feature-instant-text/ui';

/** Todas reciben el idioma de la app (ADR 0075). */
export type FeatureUi = ComponentType<{ channel: UiChannel<never>; locale: Locale }>;
/** La que va en «Dónde estás»: además de pintar lo suyo, dice cuánto enseña (ADR 0022). */
export type HereUi = ComponentType<{ channel: UiChannel<never>; locale: Locale; shows(what: Shows): void }>;
/** Lo que una funcionalidad dibuja encima del juego (ADR 0048): sabe dónde se ve cada pantalla y cuánto mide el hueco. */
export type OverGameUi = ComponentType<{ channel: UiChannel<never>; locale: Locale; screens: PlacedScreen[]; width: number; height: number }>;

/** Las que tienen un panel propio en la columna (`COLUMN`). Hoy, ninguna: van en «Dónde estás» o en la sala. */
export const features: Record<string, FeatureUi> = {
};

/**
 * La columna, de arriba abajo. La decide la app, no cada funcionalidad: así unas pueden ir dentro de otras sin conocerse.
 * `here` es «Dónde estás», con dentro las de `IN_HERE`; `room`, la sala, con las de `IN_ROOM` y el chat.
 */
export const COLUMN: readonly string[] = ['here', 'room'];

type AnyChannel = { channel: UiChannel<never>; locale: Locale };
/**
 * Lo que pone cada una en la sala, donde cada persona sale una vez (ADR 0022): a ti, a los demás y, entre lo que se puede
 * hacer con uno de ellos al abrirlo, lo suyo. Quién hay lo dice la sala.
 */
export const IN_ROOM = {
  you: { id: 'status-panel', Ui: StatusPanel as ComponentType<AnyChannel & { compact: boolean }> },
  friends: { id: 'friend-panel', Ui: FriendPanel as ComponentType<AnyChannel & Omit<FriendPanelProps, 'channel'>> },
  each: { id: 'friends-on-map', Ui: FollowButton as ComponentType<AnyChannel & { id: string }> },
} as const;

/**
 * En Ajustes → Partida, en su orden. Solo están montadas mientras se ve: lo que se elige lo guarda su lógica,
 * o la propia ventana si es de la interfaz (lo que se ve del rival, `sslink.encounter`).
 */
export const IN_SETTINGS: Record<string, FeatureUi> = {
  'friend-panel': BattleSettings as FeatureUi,
  'exp-share': ExpShare as FeatureUi,
  'instant-text': InstantText as FeatureUi,
  rematch: RematchSetting as FeatureUi,
  'encounter-panel': EncounterSettingsTab as FeatureUi,
};

/** Dentro de «Dónde estás», en su orden (ADR 0022). Lo que dice cada una de lo que enseña (`Shows`) decide quién se aparta. */
export const IN_HERE: Readonly<Record<string, HereUi>> = {
  'encounter-panel': EncounterPanel as HereUi,
  'wild-panel': WildPanel as HereUi,
  'item-panel': ItemPanel as HereUi,
  repel: Repel as HereUi,
};

/** Lo que recuerda la portada de cada partida (`last-game.ts`): quién sabe el sitio, el equipo y si el mapa está libre (sin menús encima), y cómo se leen en sus mensajes. */
export const ON_COVER = {
  place: { id: 'wild-panel', read: placeIn },
  team: { id: 'status-panel', read: teamIn },
  free: { id: 'status-panel', read: freeIn },
} as const;

/** Encima del juego, dentro de su hueco (también a pantalla completa), por id: lo que dibujan las funcionalidades (ADR 0048). */
export const OVER_GAME: Readonly<Record<string, OverGameUi>> = {
  'friends-on-map': FriendsOnMapOverlay as OverGameUi,
  rematch: RematchQuestion as OverGameUi,
};
