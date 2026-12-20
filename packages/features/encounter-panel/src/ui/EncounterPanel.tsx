import type { UiChannel } from '@ss-link/core';
import { speciesName } from '@ss-link/family-pokemon';
import { MonSummary, useChartKind, useGameNames } from '@ss-link/family-pokemon/ui';
import { useEffect, useId, useState } from 'react';
import type { EncounterMsg, EncounterPanelMessage } from '../messages';

/**
 * Los salvajes del combate, con su tarjeta abierta: naturaleza, stats, IVs, EVs, habilidad y movimientos. Fuera de
 * combate, o contra un entrenador (llegará con sus ajustes, #116), no enseña nada. Todo el texto va como texto.
 */
export function EncounterPanel({ channel }: { channel: UiChannel<EncounterPanelMessage> }) {
  const [msg, setMsg] = useState<EncounterMsg | null>(null);
  const [chart, setChart] = useChartKind();
  const baseId = useId();
  const names = useGameNames(channel);
  useEffect(() => {
    // Por el canal van también los nombres del juego, que no son del combate.
    const sub = channel.on((m) => {
      if (typeof m === 'object' && m !== null && ('reason' in m || 'foes' in m)) setMsg(m);
    });
    return () => sub.dispose();
  }, [channel]);

  if (!msg || 'reason' in msg || msg.kind !== 'wild') return null;
  return (
    <>
      {msg.foes.flatMap((side) => side.mons).map((mon, i) => (
        <div key={`${mon.pid}-${i}`} className="encounter">
          <h2>{speciesName(mon.species)} salvaje</h2>
          <p className="mono">{`Nv. ${mon.level} · PS ${mon.hp}/${mon.maxHp}`}</p>
          {/* La columna lateral es estrecha: las gráficas, debajo de la tabla. */}
          <MonSummary mon={mon} id={`${baseId}-${i}`} chart={chart} onChart={setChart} layout="inline" names={names} />
        </div>
      ))}
    </>
  );
}
