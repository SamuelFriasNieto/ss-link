// Interfaces de las funcionalidades (src/ui de cada plugin), por id. Se rellena en la tarea 12.
import type { UiChannel } from '@ss-link/core';
import type { ComponentType } from 'react';

export type FeatureUi = ComponentType<{ channel: UiChannel<never> }>;

export const features: Record<string, FeatureUi> = {};
