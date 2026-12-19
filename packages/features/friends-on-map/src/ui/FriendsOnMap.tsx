import type { UiChannel } from '@ss-link/core';
import { useEffect, useRef, useState } from 'react';
import type { FriendsOnMapMsg, FriendsOnMapRequest, MapFriend } from '../messages';
import { keepOnly, toggleFollow, useFollowed } from './follow';
import { COLORS } from './plan';

/**
 * Un botón «Seguir» por amigo de la sala (ADR 0048): sale su etiqueta arriba del juego y una flecha hacia él. Va dentro de
 * la sección de la sala: sin título propio.
 */
export function FriendsOnMap({ channel }: { channel: UiChannel<FriendsOnMapMsg | FriendsOnMapRequest> }) {
  const [friends, setFriends] = useState<MapFriend[]>([]);
  const following = useFollowed();
  const byMouse = useRef(false);

  useEffect(() => {
    const sub = channel.on((m) => {
      if (!('friends' in m)) return;
      setFriends(m.friends);
      keepOnly(new Set(m.friends.map((f) => f.id)));
    });
    channel.post({ ready: true });
    return () => sub.dispose();
  }, [channel]);

  if (friends.length === 0) return null;
  return (
    <ul className="follow-list">
      {friends.map(({ id, name }) => {
        const at = following.indexOf(id);
        return (
          <li key={id}>
            <span>{name}</span>
            <button
              type="button"
              aria-pressed={at >= 0}
              aria-label={`Seguir a ${name}`}
              title="Una etiqueta y una flecha encima del juego te dicen dónde está"
              onPointerDown={() => (byMouse.current = true)}
              onKeyDown={() => (byMouse.current = false)}
              onClick={(e) => {
                toggleFollow(id);
                // Con el foco en el botón, el teclado no llega al juego. Quien ha venido con el tabulador se queda donde está.
                if (byMouse.current) e.currentTarget.blur();
                byMouse.current = false;
              }}
            >
              {at >= 0 ? (
                <>
                  <svg className="follow-dot" viewBox="0 0 8 8" aria-hidden="true">
                    <circle cx="4" cy="4" r="4" fill={COLORS[at % COLORS.length]} />
                  </svg>{' '}
                  Siguiendo
                </>
              ) : (
                'Seguir'
              )}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
