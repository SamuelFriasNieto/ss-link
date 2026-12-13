// Interfaces de las funcionalidades (src/ui de cada plugin), por id; la lógica está en ../plugins.ts.
import type { UiChannel } from '@ss-link/core';
import { MemoryExplorer } from '@ss-link/feature-memory-explorer/ui';
import { StatusPanel } from '@ss-link/feature-status-panel/ui';
import type { ComponentType } from 'react';
import { FriendPanel } from '@ss-link/feature-friend-panel/ui';
import { EncounterPanel } from '@ss-link/feature-encounter-panel/ui';
import { FriendsOnMap } from '@ss-link/feature-friends-on-map/ui';

export type FeatureUi = ComponentType<{ channel: UiChannel<never> }>;

export const features: Record<string, FeatureUi> = {
  'status-panel': StatusPanel as FeatureUi,
  'memory-explorer': MemoryExplorer as FeatureUi,
  'friend-panel': FriendPanel as FeatureUi,
  'encounter-panel': EncounterPanel as FeatureUi,
  'friends-on-map': FriendsOnMap as FeatureUi,
};
