import { identifyRom } from '@ss-link/core';
import { romFile } from '../apps/desktop/src/engine/rom-file';
import { plugins } from '../apps/desktop/src/plugins';
import { helper, testing, UnavailableTest } from './engines';

export { UnavailableTest };

/** Los datos de prueba del juego de esa ROM. `needs`: las ayudas sin las que la prueba no se puede hacer. */
export async function game(path: string, ...needs: Parameters<typeof helper>[1][]) {
  const identity = await identifyRom(romFile(path), path, plugins);
  if (!identity?.match) throw new Error('Ningún motor reconoce la ROM');
  const { match } = identity;
  testing(match, ...needs);
  const dataForMatch = helper(match, 'dataForMatch');
  return { ...testing(match, 'testData').testData(match), battleContext: 'ausente' in dataForMatch ? undefined : dataForMatch(match).battleContext };
}

export function requireSameProgram(first: string, second: string) {
  if (first !== second) throw new Error('Esta prueba necesita dos juegos del mismo programa');
}

export function missingRole(roles: object[]) {
  for (const role of roles) if ('ausente' in role) return String(role.ausente);
}

export function required<T extends object>(role: T | { ausente: string }): T {
  if ('ausente' in role) throw new UnavailableTest(role.ausente);
  return role;
}

/** Cómo acaba una herramienta que no ha podido seguir: lo que el juego no tiene se dice y no es un fallo. */
export function exitCode(err: unknown): 0 | 1 {
  if (err instanceof UnavailableTest) {
    console.log('No disponible en este juego:', err.message);
    return 0;
  }
  console.error(err);
  return 1;
}

/** Con una sola copia, el compañero simulado juega con el mismo programa. */
export function partnerPath(args: string[]) {
  const index = args.indexOf('--rom-b');
  if (index < 0) return;
  const [, path] = args.splice(index, 2);
  if (!path || path.startsWith('--')) throw new Error('Falta la ROM de --rom-b');
  return path;
}
