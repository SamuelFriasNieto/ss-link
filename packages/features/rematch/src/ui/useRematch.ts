import type { UiChannel } from '@ss-link/core';
import { useEffect, useState } from 'react';
import type { RematchMsg, RematchRequest } from '../messages';

/** Lo último que ha dicho la lógica. Al montarse lo pide: puede haberlo mandado antes. */
export function useRematch(channel: UiChannel<RematchMsg | RematchRequest>): RematchMsg | null {
  const [msg, setMsg] = useState<RematchMsg | null>(null);
  useEffect(() => {
    const sub = channel.on((m) => {
      if ('ask' in m) setMsg(m);
    });
    channel.post({ t: 'get' });
    return () => sub.dispose();
  }, [channel]);
  return msg;
}
