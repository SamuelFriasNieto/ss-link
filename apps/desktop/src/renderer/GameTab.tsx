// Ajustes → Partida: los ajustes de las funcionalidades que cambian el juego cargado (`IN_SETTINGS`, en features.ts).
import { Children, type ReactNode } from 'react';

export function GameTab({ loaded, children }: { loaded: boolean; children: ReactNode }) {
  return Children.count(children) > 0 ? children : <p className="muted">{loaded ? 'Este juego no tiene ajustes propios.' : 'Carga un juego para ver sus ajustes.'}</p>;
}
