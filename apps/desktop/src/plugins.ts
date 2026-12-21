// Raíz de composición (ADR 0002): la lista fija de plugins de la app de escritorio (lógica, en el motor).
import type { Plugins } from '@ss-link/core';
import { hgssEngine } from '@ss-link/engine-pokemon-hgss';
import { pokemonFamily } from '@ss-link/family-pokemon';
import { statusPanelLogic } from '@ss-link/feature-status-panel/logic';
import { ndsSystem } from '@ss-link/system-nds';
import { friendPanelLogic } from '@ss-link/feature-friend-panel/logic';
import { encounterPanelLogic } from '@ss-link/feature-encounter-panel/logic';
import { friendsOnMapLogic } from '@ss-link/feature-friends-on-map/logic';
import { expShareLogic } from '@ss-link/feature-exp-share/logic';
import { wildPanelLogic } from '@ss-link/feature-wild-panel/logic';

export const plugins: Plugins = {
  systems: [ndsSystem],
  families: [pokemonFamily],
  engines: [hgssEngine],
  features: [statusPanelLogic, friendPanelLogic, friendsOnMapLogic, encounterPanelLogic, expShareLogic, wildPanelLogic],
};
