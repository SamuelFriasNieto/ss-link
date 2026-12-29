import type { Locale, UiChannel } from '@ss-link/core';
import { useEffect, useState } from 'react';
import type { FriendsOnMapMsg, FriendsOnMapRequest } from '../messages';
import { texts } from '../texts';
import { toggleFollow, useFollowed } from './follow';
import { COLORS } from './plan';

/**
 * «Seguir» a un amigo de la sala (ADR 0048): sale su etiqueta arriba del juego y una flecha hacia él. La app lo pone entre
 * lo que se puede hacer con cada persona. Si con ese amigo no se puede, no sale.
 */
export function FollowButton({ locale, channel, id }: { locale: Locale; channel: UiChannel<FriendsOnMapMsg | FriendsOnMapRequest>; id: string }) {
  const t = texts[locale].follow;
  const [name, setName] = useState<string | null>(null);
  const at = useFollowed().indexOf(id);

  useEffect(() => {
    const sub = channel.on((m) => {
      if ('friends' in m) setName(m.friends.find((f) => f.id === id)?.name ?? null);
    });
    channel.post({ ready: true });
    return () => sub.dispose();
  }, [channel, id]);

  if (name === null) return null;
  return (
    <button
      type="button"
      aria-pressed={at >= 0}
      aria-label={t.label(name)}
      title={t.title}
      onClick={() => toggleFollow(id)}
    >
      {at >= 0 ? (
        <>
          <svg className="follow-dot" viewBox="0 0 8 8" aria-hidden="true">
            <circle cx="4" cy="4" r="4" fill={COLORS[at % COLORS.length]} />
          </svg>{' '}
          {t.following}
        </>
      ) : (
        t.button
      )}
    </button>
  );
}
