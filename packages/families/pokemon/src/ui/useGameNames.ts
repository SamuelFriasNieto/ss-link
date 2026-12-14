import { useEffect, useMemo, useState } from 'react';
import { type GameNames, gameNames, type NamesMsg } from '../names';
import type { SpriteChannel } from './MonSprite';

type Lists = Partial<Omit<NamesMsg, 't'>>;

const list = (x: unknown): readonly string[] | null => (Array.isArray(x) && x.every((s) => typeof s === 'string') ? (x as string[]) : null);

/** Un `NamesMsg` (no su propia petición: trae alguna lista), con cada lista validada. */
function parse(m: unknown): Lists | null {
  if (typeof m !== 'object' || m === null) return null;
  const o = m as Record<string, unknown>;
  if (o.t !== 'names' || !('moves' in o || 'abilities' in o || 'items' in o)) return null;
  return { moves: list(o.moves), abilities: list(o.abilities), items: list(o.items) };
}

/**
 * Los nombres de movimientos, habilidades y objetos tal como los escribe la ROM de quien los ve (ADR 0042). Los pide una
 * vez por canal; hasta que llegan (o si no se pueden leer) salen los de la app.
 */
export function useGameNames(channel: SpriteChannel): GameNames {
  const [rom, setRom] = useState<Lists>({});
  useEffect(() => {
    const sub = channel.on((m) => {
      const lists = parse(m);
      if (lists) setRom(lists);
    });
    channel.post({ t: 'names' });
    return () => sub.dispose();
  }, [channel]);
  return useMemo(() => gameNames(rom), [rom]);
}
