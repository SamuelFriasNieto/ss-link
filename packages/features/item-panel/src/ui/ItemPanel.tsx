import type { UiChannel } from '@ss-link/core';
import { machineMove, type MapItem, type MapItemKind } from '@ss-link/family-pokemon';
import { Fold, type Shows, useGameNames, useShows } from '@ss-link/family-pokemon/ui';
import { useEffect, useState } from 'react';
import type { ItemPanelMessage, ItemsMsg } from '../messages';

/** En el orden en que se enseñan. */
const KINDS: Record<MapItemKind, string> = { ball: 'En el suelo', hidden: 'Ocultos', gift: 'Regalos' };
/** Una clase de un juego que esta versión de la app aún no conoce (ADR 0067). */
const OTHER = 'Otros';

/** Dónde se recuerda si se dice qué es cada oculto. De fábrica no, para no destripar. */
export const NAME_HIDDEN_STORAGE_KEY = 'sslink.nameHidden';
function loadNameHidden(): boolean {
  try {
    return localStorage.getItem(NAME_HIDDEN_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}
function saveNameHidden(on: boolean): void {
  try {
    localStorage.setItem(NAME_HIDDEN_STORAGE_KEY, String(on));
  } catch {
    // Sin almacenamiento, la elección dura hasta cerrar la ventana.
  }
}

type At = { x: number; y: number };
const steps = (item: MapItem, at: At | null) => (at && item.x !== null && item.y !== null ? Math.abs(item.x - at.x) + Math.abs(item.y - at.y) : null);

/** Desde la derecha y en el sentido del reloj: en el mapa, la `y` crece hacia abajo. */
const WAYS = ['a la derecha', 'abajo a la derecha', 'abajo', 'abajo a la izquierda', 'a la izquierda', 'arriba a la izquierda', 'arriba', 'arriba a la derecha'];
function whereIs(item: MapItem, at: At | null): string {
  if (item.taken) return 'cogido';
  if (item.x === null || item.y === null) return item.kind === 'gift' ? 'regalo' : '';
  const n = steps(item, at);
  if (at === null || n === null) return '';
  if (n === 0) return 'aquí';
  const turn = Math.round(Math.atan2(item.y - at.y, item.x - at.x) / (Math.PI / 4));
  return `${n} ${n === 1 ? 'paso' : 'pasos'} ${WAYS[(turn + 8) % 8]}`;
}

/** Cuántos se ven sin abrir nada. */
const NEAR = 2;

/** Primero los que quedan y, de ellos, los más cercanos; los que no se sabe dónde están, detrás. */
const inOrder = (items: MapItem[], at: At | null) =>
  items.toSorted((a, b) => Number(a.taken) - Number(b.taken) || (steps(a, at) ?? Number.MAX_SAFE_INTEGER) - (steps(b, at) ?? Number.MAX_SAFE_INTEGER));

/**
 * Los objetos que se pueden conseguir en el mapa donde está el jugador: en el suelo, ocultos y regalados, con hacia dónde y a
 * cuántos pasos están, y los que ya tiene tachados. A la vista, solo los más cercanos de los que quedan; la lista entera, plegada. Sin objetos en el mapa, no
 * pinta nada.
 */
export function ItemPanel({ channel, shows }: { channel: UiChannel<ItemPanelMessage>; shows(what: Shows): void }) {
  const [msg, setMsg] = useState<ItemsMsg | null>(null);
  const names = useGameNames(channel);
  const [nameHidden, setNameHidden] = useState(loadNameHidden);
  useEffect(() => {
    // Por el canal van también los nombres del juego, que no son de los objetos del mapa.
    const sub = channel.on((m) => {
      if (typeof m === 'object' && m !== null && ('place' in m || 'reason' in m)) setMsg(m);
    });
    return () => sub.dispose();
  }, [channel]);
  useShows(shows, msg && 'items' in msg && msg.items.length > 0 ? 'some' : 'nothing');
  if (!msg || 'reason' in msg || msg.items.length === 0) return null;
  const { items, at } = msg;
  const nameOf = ({ item, count }: MapItem): string => {
    const move = machineMove(item);
    const moveName = move === null ? null : names.move(move);
    return `${names.item(item) ?? `#${item}`}${moveName ? `: ${moveName}` : ''}${count > 1 ? ` ×${count}` : ''}`;
  };
  const known = Object.keys(KINDS) as MapItemKind[];
  const groups = [
    ...known.map((kind) => ({ name: KINDS[kind], own: items.filter((i) => i.kind === kind) })),
    { name: OTHER, own: items.filter((i) => !known.includes(i.kind)) },
  ].filter((g) => g.own.length > 0);
  const hiddenName = (i: MapItem) => i.kind === 'hidden' && !i.taken && !nameHidden;
  const left = inOrder(items, at).filter((i) => !i.taken);
  const near = left.filter((i) => steps(i, at) !== null).slice(0, NEAR);
  const details = (
    <>
      {groups.map(({ name, own }) => (
        <section key={name} className="item-group">
          <h3>{`${name} · quedan ${own.filter((i) => !i.taken).length} de ${own.length}`}</h3>
          <ul className="item-list" aria-label={name}>
            {inOrder(own, at).map((i, n) => (
              <li key={n} className={i.taken ? 'map-item taken' : 'map-item'}>
                <span className="mon-name">{hiddenName(i) ? '???' : nameOf(i)}</span>
                <span className="map-item-where">{whereIs(i, at)}</span>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {items.some((i) => i.kind === 'hidden') && (
        <label className="item-name-hidden">
          <input
            type="checkbox"
            checked={nameHidden}
            onChange={(e) => {
              setNameHidden(e.target.checked);
              saveNameHidden(e.target.checked);
            }}
          />
          Nombrar ocultos
        </label>
      )}
    </>
  );
  return (
    <>
      {near.map((i, n) => (
        <p key={n} className="near-item">
          <b>{hiddenName(i) ? 'Objeto oculto' : nameOf(i)}</b>
          <span>{whereIs(i, at)}</span>
        </p>
      ))}
      <Fold title={`Todos los objetos: quedan ${left.length} de ${items.length}`}>{details}</Fold>
    </>
  );
}
