import type { WildExtra } from '@ss-link/family-pokemon';
import { Fold } from '@ss-link/family-pokemon/ui';
import type { Texts } from '../texts';
import type { WildExtras } from './useWildExtras';

/** Una casilla por cada cosa que tiene este juego de las que hay que pedir, y otra para todas. */
export function ExtrasPicker({ t, offered, chosen }: { t: Texts; offered: readonly WildExtra[]; chosen: WildExtras }) {
  const box = (name: string, extras: readonly WildExtra[]) => (
    <label key={name} className="wild-extra">
      <input type="checkbox" checked={extras.every(chosen.has)} onChange={(e) => chosen.set(extras, e.target.checked)} />
      {name}
    </label>
  );
  return (
    <Fold title={t.extras.title}>
      {box(t.extras.all, offered)}
      {offered.map((extra) => box(t.extras.names[extra], [extra]))}
    </Fold>
  );
}
