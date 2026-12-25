// Raíz de composición (ADR 0002): la lista fija de plugins de la app de escritorio (lógica, en el motor).
import type { Plugins } from '@ss-link/core';
import { gen4Engine } from '@ss-link/engine-pokemon-gen4';
import { gen5Engine } from '@ss-link/engine-pokemon-gen5';
import { pokemonFamily } from '@ss-link/family-pokemon';
import { statusPanelLogic } from '@ss-link/feature-status-panel/logic';
import { ndsSystem } from '@ss-link/system-nds';
import { friendPanelLogic } from '@ss-link/feature-friend-panel/logic';
import { encounterPanelLogic } from '@ss-link/feature-encounter-panel/logic';
import { friendsOnMapLogic } from '@ss-link/feature-friends-on-map/logic';
import { expShareLogic } from '@ss-link/feature-exp-share/logic';
import { itemPanelLogic } from '@ss-link/feature-item-panel/logic';
import { wildPanelLogic } from '@ss-link/feature-wild-panel/logic';
import { repelLogic } from '@ss-link/feature-repel/logic';
import { instantTextLogic } from '@ss-link/feature-instant-text/logic';

export const plugins: Plugins = {
  systems: [ndsSystem],
  families: [pokemonFamily],
  engines: [gen4Engine, gen5Engine],
  features: [statusPanelLogic, friendPanelLogic, friendsOnMapLogic, encounterPanelLogic, expShareLogic, wildPanelLogic, itemPanelLogic, repelLogic, instantTextLogic],
};
