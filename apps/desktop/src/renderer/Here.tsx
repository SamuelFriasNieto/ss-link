// «Dónde estás» (ADR 0022): la primera sección de la columna, con lo del sitio donde está el jugador o el rival en combate. La
// app decide qué se ve junto; cada funcionalidad pinta lo suyo y dice cuánto enseña (`Shows`).
import type { Shows } from '@ss-link/family-pokemon/ui';
import { useMemo, useState, type ReactNode } from 'react';
import { useFocusBack } from './focus-back';

export interface HereProps {
  /** Las que tiene este juego, en su orden. */
  ids: readonly string[];
  /** Las quitadas en Ajustes → Disposición: siguen montadas, para no perderse lo que llegue. */
  hidden: readonly string[];
  /** Quitada entera. */
  off: boolean;
  focusGame(): void;
  render(id: string, shows: (what: Shows) => void): ReactNode;
}

export function Here({ ids, hidden, off, focusGame, render }: HereProps) {
  const [shows, setShows] = useState<Readonly<Record<string, Shows>>>({});
  const toGame = useFocusBack<HTMLElement>(focusGame);
  const active = ids.filter((id) => !hidden.includes(id) && (shows[id] ?? 'nothing') !== 'nothing');
  /** La primera que se queda con todo: el rival en combate y, si no, lo buscado. */
  const alone = active.find((id) => shows[id] === 'all');
  const key = ids.join();
  const tell = useMemo(
    () => Object.fromEntries(key.split(',').map((id) => [id, (what: Shows) => setShows((s) => (s[id] === what ? s : { ...s, [id]: what }))])),
    [key],
  );
  return (
    <section ref={toGame.ref} className={off ? 'here off' : 'here'} hidden={active.length === 0} onChange={toGame.after(() => {})}>
      {ids.map((id) => (
        <div key={id} data-feature={id} hidden={alone ? id !== alone : !active.includes(id)}>
          {render(id, tell[id])}
        </div>
      ))}
    </section>
  );
}
