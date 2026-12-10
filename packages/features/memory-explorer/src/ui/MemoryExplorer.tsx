import type { UiChannel } from '@ss-link/core';
import { useEffect, useState } from 'react';
import type { Candidate, ExplorerCmd, ExplorerMsg, Filter, Width } from '../messages';

const hex = (n: number, pad = 0) => `0x${n.toString(16).toUpperCase().padStart(pad, '0')}`;

/** La cadena de punteros encontrada, en JSON: base, desplazamientos y tipo. Pasa sus valores al formato de `versions/*.json` del motor. */
export function fieldRefSnippet(base: number, offsets: number[], width: Width): string {
  return JSON.stringify({ base: hex(base, 8), offsets: offsets.map((o) => hex(o)), type: `u${width}` });
}

const copy = (text: string) => void navigator.clipboard?.writeText(text);
const parseNum = (raw: string) => {
  const n = Number(raw.trim());
  return raw.trim() && Number.isInteger(n) ? n : undefined;
};

/** Interfaz del explorador: los filtros los ejecuta la lógica en el motor. */
export function MemoryExplorer({ channel }: { channel: UiChannel<ExplorerCmd | ExplorerMsg> }) {
  const [width, setWidth] = useState<Width>(16);
  const [value, setValue] = useState('');
  const [by, setBy] = useState('');
  const [count, setCount] = useState<number | null>(null);
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [pointers, setPointers] = useState<{ target: number; found: { addr: number; offset: number }[] } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const sub = channel.on((m) => {
      const msg = m as ExplorerMsg;
      if (msg.t === 'count') {
        setCount(msg.count);
        setCandidates(msg.candidates); // el refresco periódico no borra los avisos: solo la siguiente acción
      } else if (msg.t === 'pointers') setPointers({ target: msg.target, found: msg.found });
      else if (msg.t === 'error') setError(msg.message);
    });
    return () => sub.dispose();
  }, [channel]);

  const send = (m: ExplorerCmd) => {
    setError(null);
    channel.post(m);
  };
  const apply = (filter: Filter) => {
    setPointers(null);
    send({ t: 'apply', filter });
  };

  return (
    <>
      <h2>Explorador de memoria</h2>
      <div className="ex-row">
        <select value={width} onChange={(e) => setWidth(Number(e.target.value) as Width)}>
          <option value={8}>8 bits</option>
          <option value={16}>16 bits</option>
          <option value={32}>32 bits</option>
        </select>
        <button onClick={() => (setPointers(null), send({ t: 'start', width }))}>Nueva búsqueda</button>
        <span className="muted">{count === null ? '' : `${count.toLocaleString('es')} candidatos`}</span>
      </div>
      <div className="ex-row">
        <input className="mono" placeholder="valor" size={8} value={value} onChange={(e) => setValue(e.target.value)} />
        <button
          onClick={() => {
            const v = parseNum(value);
            if (v === undefined) setError('Escribe un valor');
            else apply({ kind: 'eq', value: v });
          }}
        >
          Igual a
        </button>
        <button onClick={() => apply({ kind: 'changed' })}>Ha cambiado</button>
        <button onClick={() => apply({ kind: 'unchanged' })}>No ha cambiado</button>
      </div>
      <div className="ex-row">
        <input className="mono" placeholder="en (opcional)" size={10} value={by} onChange={(e) => setBy(e.target.value)} />
        <button onClick={() => apply({ kind: 'increased', by: parseNum(by) })}>Ha subido</button>
        <button onClick={() => apply({ kind: 'decreased', by: parseNum(by) })}>Ha bajado</button>
      </div>
      {error && <p className="warn">{error}</p>}
      {candidates.length > 0 && (
        <table className="mono ex-table">
          <thead>
            <tr>
              <th>Dirección</th>
              <th>Ahora</th>
              <th>Antes</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {candidates.map((c) => (
              <tr key={c.addr}>
                <td>{hex(c.addr, 8)}</td>
                <td>{c.value}</td>
                <td>{c.previous}</td>
                <td>
                  <button onClick={() => send({ t: 'pointers', target: c.addr })}>Punteros</button>
                  <button onClick={() => copy(fieldRefSnippet(c.addr, [], width))}>Copiar JSON</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {pointers && (
        <div className="ex-pointers mono">
          <p>
            {pointers.found.length
              ? `Punteros a ${hex(pointers.target, 8)} (puntero + desplazamiento):`
              : `Ningún puntero a ${hex(pointers.target, 8)} a menos de 0x1000 bytes`}
          </p>
          {pointers.found.map((p) => (
            <div key={p.addr}>
              {`${hex(p.addr, 8)} + ${hex(p.offset)} `}
              <button onClick={() => copy(fieldRefSnippet(p.addr, [p.offset], width))}>Copiar JSON</button>
              <button onClick={() => send({ t: 'pointers', target: p.addr })}>Punteros a este</button>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
