import type { UiChannel } from '@ss-link/core';
import { speciesName } from '@ss-link/family-pokemon';
import { useEffect, useId, useState } from 'react';
import type { StatusMsg } from '../messages';
import { type ChartKind, MonSummary } from './MonSummary';

/** Dónde recuerda la ventana si los IVs y EVs se ven como estrellas o como barras. */
const CHART_KEY = 'status-panel.chart';

/** La gráfica elegida la última vez. Sin almacenamiento (o si falla), las estrellas. */
function savedChart(): ChartKind {
  try {
    return localStorage.getItem(CHART_KEY) === 'bars' ? 'bars' : 'star';
  } catch {
    return 'star';
  }
}

function saveChart(kind: ChartKind): void {
  try {
    localStorage.setItem(CHART_KEY, kind);
  } catch {
    // Sin almacenamiento, la elección dura hasta cerrar la ventana.
  }
}

/**
 * Interfaz del panel de estado. Al pasar el ratón por un Pokémon (o llegar con el teclado) enseña su resumen, salvo si
 * es un huevo. Todo el texto va como texto: los motes nunca se interpretan como HTML.
 */
export function StatusPanel({ channel }: { channel: UiChannel<StatusMsg> }) {
  const [msg, setMsg] = useState<StatusMsg | null>(null);
  /** Estrellas o barras: la misma para todos los Pokémon, y se recuerda entre sesiones. */
  const [chart, setChart] = useState<ChartKind>(savedChart);
  const chooseChart = (kind: ChartKind) => {
    setChart(kind);
    saveChart(kind);
  };
  /**
   * El hueco bajo el ratón y el que tiene el foco del teclado, por separado para que uno no cierre la tarjeta del otro.
   * Siguen abiertos aunque lleguen mensajes nuevos, y se olvidan si la lista desaparece (sin ella no hay `mouseleave`).
   */
  const [hovered, setHovered] = useState<number | null>(null);
  const [focused, setFocused] = useState<number | null>(null);
  const open = hovered ?? focused;
  const baseId = useId();
  useEffect(() => {
    const sub = channel.on((m) => {
      setMsg(m);
      if ('reason' in m.party) {
        setHovered(null);
        setFocused(null);
      }
    });
    return () => sub.dispose();
  }, [channel]);

  if (!msg) return <p className="muted">Esperando datos del juego…</p>;
  const { position, party } = msg;
  return (
    <>
      <h2>Estado</h2>
      <p className="mono">{'reason' in position ? position.reason : `Mapa ${position.mapId} · X ${position.x} · Y ${position.y}`}</p>
      {'reason' in party ? (
        <p className="muted">{party.reason}</p>
      ) : (
        <>
          <ul className="party">
            {party.mons.map((m, i) => {
              const shown = open === i && !m.egg;
              const cardId = `${baseId}-mon-${i}`;
              return (
                <li
                  key={`${m.pid}-${i}`}
                  className="party-mon"
                  tabIndex={0}
                  aria-describedby={shown ? cardId : undefined}
                  onMouseEnter={() => setHovered(i)}
                  onMouseLeave={() => setHovered(null)}
                  onFocus={() => setFocused(i)}
                  onBlur={(e) => {
                    // El foco que pasa a la tarjeta (al interruptor) sigue dentro: cerrarla lo perdería.
                    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocused(null);
                  }}
                >
                  <span>{`${m.nickname} (${speciesName(m.species)}) Nv. ${m.level} — PS ${m.hp}/${m.maxHp}`}</span>
                  {shown && <MonSummary mon={m} id={cardId} chart={chart} onChart={chooseChart} />}
                </li>
              );
            })}
          </ul>
          {party.source === 'scan' && <p className="muted">equipo encontrado automáticamente</p>}
        </>
      )}
    </>
  );
}
