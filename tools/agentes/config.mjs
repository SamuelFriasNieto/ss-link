// Configuración del orquestador (ADR 0045): C:\ss-agente\config.json, fuera del repositorio. Si falta, los valores por
// defecto; si trae algo, pisa campo a campo.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/** Una ventana horaria a medias se completa con esta. */
const WINDOW = { desde: '01:00', hasta: '07:30' };

export const DEFAULTS = {
  /** Sin ventana: el orquestador se lanza a mano y trabaja hasta que no quedan tickets o llega al tope. */
  ventana: null,
  /** Tope de tickets cada vez que se lanza. */
  ticketsPorVez: 4,
  minutosPorTicket: 120,
  /** No se empieza un ticket con menos minutos que estos hasta el final de la ventana. */
  minutosMinimos: 30,
  maxTurns: 150,
  modelo: 'sonnet',
  proveedor: 'claude',
  modeloCodex: null,
  paralelo: 1,
  grupos: [],
  esperaCiMinutos: 5,
  /** Cuánto se espera seguido, sin que nada avance, a que se una el PR que bloquea a los tickets que quedan. */
  esperaCiMaxMinutos: 60,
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
export function loadConfig(path, env = {}) {
  let file = {};
  if (existsSync(path)) {
    try {
      file = JSON.parse(readFileSync(path, 'utf8'));
    } catch (err) {
      throw new Error(`config.json no es un JSON válido (${path}): ${err instanceof Error ? err.message : err}`, { cause: err });
    }
  }
  if (file.ventana != null && (typeof file.ventana !== 'object' || Array.isArray(file.ventana))) {
    throw new Error(`config.json: ventana debe ser null o { "desde": "HH:MM", "hasta": "HH:MM" }, no «${JSON.stringify(file.ventana)}»`);
  }
  const c = {
    ...DEFAULTS,
    ...file,
    ...(env.SS_LINK_PROVEEDOR ? { proveedor: env.SS_LINK_PROVEEDOR } : {}),
    ...(env.SS_LINK_PARALELO ? { paralelo: Number(env.SS_LINK_PARALELO) } : {}),
    ventana: file.ventana ? { ...WINDOW, ...file.ventana } : null,
    rutas: { ...DEFAULTS.rutas, ...file.rutas },
  };
  for (const k of c.ventana ? ['desde', 'hasta'] : []) {
    if (!HHMM.test(c.ventana[k])) throw new Error(`config.json: ventana.${k} debe ser HH:MM, no «${c.ventana[k]}»`);
  }
  for (const k of ['ticketsPorVez', 'minutosPorTicket', 'maxTurns', 'esperaCiMinutos', 'esperaCiMaxMinutos']) {
    if (!Number.isInteger(c[k]) || c[k] < 1) throw new Error(`config.json: ${k} debe ser un entero mayor que 0, no «${c[k]}»`);
  }
  if (!['claude', 'codex'].includes(c.proveedor)) throw new Error('Proveedor desconocido');
  if (c.modeloCodex !== null && (typeof c.modeloCodex !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(c.modeloCodex))) throw new Error('modeloCodex inválido');
  if (!Number.isSafeInteger(c.paralelo) || c.paralelo < 1) throw new Error('paralelo debe ser un entero positivo');
  if (!Array.isArray(c.grupos) || !c.grupos.every(g => Array.isArray(g) && g.every(n => Number.isSafeInteger(n) && n > 0))) throw new Error('grupos debe contener listas de números de issue');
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

/**
 * ¿Está `date` dentro de la ventana? El final no cuenta. La ventana puede cruzar la medianoche (23:00–07:00). Sin
 * ventana (`null`), siempre.
 */
export function inWindow(date, window) {
  if (!window) return true;
  const { desde, hasta } = window;
  const now = date.getHours() * 60 + date.getMinutes();
  const from = minutesOf(desde);
  const to = minutesOf(hasta);
  return from <= to ? now >= from && now < to : now >= from || now < to;
}

/** Minutos desde `date` hasta el final de la ventana; 0 fuera de ella; sin ventana, Infinity. */
export function minutesToWindowEnd(date, window) {
  if (!window) return Infinity;
  if (!inWindow(date, window)) return 0;
  const now = date.getHours() * 60 + date.getMinutes();
  const to = minutesOf(window.hasta);
  return to > now ? to - now : to + 24 * 60 - now;
}
