// Configuración del orquestador (ADR 0045): C:\ss-agente\config.json, fuera del repositorio. Si falta, los valores por
// defecto; si trae algo, pisa campo a campo.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export const DEFAULTS = {
  ventana: { desde: '01:00', hasta: '07:30' },
  ticketsPorNoche: 4,
  minutosPorTicket: 120,
  /** No se empieza un ticket con menos minutos que estos hasta el final de la ventana. */
  minutosMinimos: 30,
  maxTurns: 150,
  modelo: 'sonnet',
  esperaCiMinutos: 5,
  /** Quién crea y etiqueta los tickets; null: el usuario de `gh`. */
  propietario: null,
  /** Texto (expresión regular, sin distinguir mayúsculas) con el que `claude` dice que se ha llegado al límite de uso. */
  limiteUso: 'usage limit|hit your limit|limit reached|limit will reset',
  rutas: { raiz: 'C:\\ss-agente' },
};

const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;
const minutesOf = (hhmm) => {
  const [, h, m] = HHMM.exec(hhmm);
  return Number(h) * 60 + Number(m);
};

/** Lee `path` (si existe) y devuelve la configuración completa. Lanza con un mensaje claro si está mal. */
export function loadConfig(path) {
  let file = {};
  if (existsSync(path)) {
    try {
      file = JSON.parse(readFileSync(path, 'utf8'));
    } catch (err) {
      throw new Error(`config.json no es un JSON válido (${path}): ${err instanceof Error ? err.message : err}`, { cause: err });
    }
  }
  const c = {
    ...DEFAULTS,
    ...file,
    ventana: { ...DEFAULTS.ventana, ...file.ventana },
    rutas: { ...DEFAULTS.rutas, ...file.rutas },
  };
  for (const k of ['desde', 'hasta']) {
    if (!HHMM.test(c.ventana[k])) throw new Error(`config.json: ventana.${k} debe ser HH:MM, no «${c.ventana[k]}»`);
  }
  for (const k of ['ticketsPorNoche', 'minutosPorTicket', 'maxTurns', 'esperaCiMinutos']) {
    if (!Number.isInteger(c[k]) || c[k] < 1) throw new Error(`config.json: ${k} debe ser un entero mayor que 0, no «${c[k]}»`);
  }
  const raiz = c.rutas.raiz;
  c.rutas = {
    repo: join(raiz, 'ss-link'),
    recursos: join(raiz, 'recursos'),
    trabajo: join(raiz, 'trabajo'),
    logs: join(raiz, 'logs'),
    revisiones: join(raiz, 'revisiones'),
    cerrojo: join(raiz, 'orquestador.lock'),
    ...c.rutas,
  };
  return c;
}

/** ¿Está `date` dentro de la ventana? El final no cuenta. La ventana puede cruzar la medianoche (23:00–07:00). */
export function inWindow(date, { desde, hasta }) {
  const now = date.getHours() * 60 + date.getMinutes();
  const from = minutesOf(desde);
  const to = minutesOf(hasta);
  return from <= to ? now >= from && now < to : now >= from || now < to;
}

/** Minutos desde `date` hasta el final de la ventana; 0 fuera de ella. */
export function minutesToWindowEnd(date, window) {
  if (!inWindow(date, window)) return 0;
  const now = date.getHours() * 60 + date.getMinutes();
  const to = minutesOf(window.hasta);
  return to > now ? to - now : to + 24 * 60 - now;
}
