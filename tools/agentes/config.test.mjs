import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { DEFAULTS, inWindow, loadConfig, minutesToWindowEnd } from './config.mjs';

const dirs = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});
const tmp = () => {
  const d = mkdtempSync(join(tmpdir(), 'sslink-agentes-'));
  dirs.push(d);
  return d;
};

describe('loadConfig', () => {
  test('sin archivo, los valores por defecto, con las rutas derivadas de la raíz', () => {
    const c = loadConfig(join(tmp(), 'no-existe.json'));
    expect(c.ventana).toBeNull(); // se lanza a mano: sin ventana horaria
    expect(c.ticketsPorVez).toBe(4);
    expect(c.minutosPorTicket).toBe(120);
    expect(c.maxTurns).toBe(150);
    expect(c.modelo).toBe('sonnet');
    expect(c.propietario).toBeNull();
    expect(c.rutas.raiz).toBe(DEFAULTS.rutas.raiz);
    expect(c.rutas.trabajo).toBe(join(DEFAULTS.rutas.raiz, 'trabajo'));
    expect(c.rutas.logs).toBe(join(DEFAULTS.rutas.raiz, 'logs'));
    expect(c.rutas.revisiones).toBe(join(DEFAULTS.rutas.raiz, 'revisiones'));
    expect(c.rutas.cerrojo).toBe(join(DEFAULTS.rutas.raiz, 'orquestador.lock'));
    expect(c.rutas.recursos).toBe(join(DEFAULTS.rutas.raiz, 'recursos'));
  });

  test('lo que trae el archivo pisa a los valores por defecto, campo a campo', () => {
    const d = tmp();
    const f = join(d, 'config.json');
    writeFileSync(f, JSON.stringify({ ticketsPorVez: 2, ventana: { hasta: '06:00' }, rutas: { raiz: d } }));
    const c = loadConfig(f);
    expect(c.ticketsPorVez).toBe(2);
    expect(c.ventana).toEqual({ desde: '01:00', hasta: '06:00' });
    expect(c.minutosPorTicket).toBe(120);
    expect(c.rutas.raiz).toBe(d);
    expect(c.rutas.logs).toBe(join(d, 'logs'));
    expect(c.rutas.repo).toBe(join(d, 'ss-link'));
  });

  test('un archivo roto o una hora mal escrita fallan con un mensaje que lo dice', () => {
    const d = tmp();
    const f = join(d, 'config.json');
    writeFileSync(f, '{ roto');
    expect(() => loadConfig(f)).toThrow(/config\.json/);
    writeFileSync(f, JSON.stringify({ ventana: { desde: '25:00' } }));
    expect(() => loadConfig(f)).toThrow(/ventana/);
    writeFileSync(f, JSON.stringify({ ventana: '01:00-07:30' }));
    expect(() => loadConfig(f)).toThrow(/ventana/);
    writeFileSync(f, JSON.stringify({ ticketsPorVez: 0 }));
    expect(() => loadConfig(f)).toThrow(/ticketsPorVez/);
  });
});

const at = (hh, mm) => new Date(2026, 11, 16, hh, mm);

describe('ventana horaria', () => {
  const night = { desde: '01:00', hasta: '07:30' };
  const crossing = { desde: '23:00', hasta: '07:00' };

  test('sin ventana (por defecto), siempre se puede trabajar y no hay final', () => {
    expect(inWindow(at(12, 0), null)).toBe(true);
    expect(minutesToWindowEnd(at(12, 0), null)).toBe(Infinity);
  });

  test('dentro y fuera de una ventana del mismo día (fin excluido)', () => {
    expect(inWindow(at(0, 59), night)).toBe(false);
    expect(inWindow(at(1, 0), night)).toBe(true);
    expect(inWindow(at(7, 29), night)).toBe(true);
    expect(inWindow(at(7, 30), night)).toBe(false);
  });

  test('una ventana que cruza la medianoche', () => {
    expect(inWindow(at(23, 30), crossing)).toBe(true);
    expect(inWindow(at(3, 0), crossing)).toBe(true);
    expect(inWindow(at(7, 0), crossing)).toBe(false);
    expect(inWindow(at(12, 0), crossing)).toBe(false);
  });

  test('minutos hasta el final de la ventana', () => {
    expect(minutesToWindowEnd(at(7, 0), night)).toBe(30);
    expect(minutesToWindowEnd(at(23, 0), crossing)).toBe(8 * 60);
    expect(minutesToWindowEnd(at(6, 0), crossing)).toBe(60);
    expect(minutesToWindowEnd(at(12, 0), night)).toBe(0);
  });
});

test('el lanzador puede elegir proveedor y concurrencia solo para esta ejecución', () => {
  const path = join(tmp(), 'config.json');
  writeFileSync(path, JSON.stringify({ grupos: [[1, 2]] }));
  const c = loadConfig(path, { SS_LINK_PROVEEDOR: 'codex', SS_LINK_PARALELO: '3' });
  expect(c).toMatchObject({ proveedor: 'codex', paralelo: 3, grupos: [[1, 2]] });
  expect(loadConfig(path)).toMatchObject({ proveedor: 'claude', paralelo: 1 });
});
