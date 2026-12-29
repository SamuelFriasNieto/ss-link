// Ajustes → Partida: los ajustes de las funcionalidades que cambian el juego cargado (`IN_SETTINGS`, en features.ts).
import type { Locale } from '@ss-link/core';
import { Children, type ReactNode } from 'react';
import { texts } from '../texts';

export function GameTab({ loaded, locale, children }: { loaded: boolean; locale: Locale; children: ReactNode }) {
  const t = texts[locale].settings;
  return Children.count(children) > 0 ? children : <p className="muted">{loaded ? t.noGameSettings : t.noGame}</p>;
}
