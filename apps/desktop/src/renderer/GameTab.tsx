// Ajustes → Partida: los ajustes de las funcionalidades que cambian el juego cargado (`IN_SETTINGS`, en features.ts).
import { Children, type ReactNode } from 'react';

export function GameTab({ children }: { children: ReactNode }) {
  return Children.count(children) > 0 ? children : <p className="muted">Carga un juego para ver sus ajustes.</p>;
}
