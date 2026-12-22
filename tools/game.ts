import { readFileSync } from 'node:fs';
import { identifyRom } from '@ss-link/core';
import { dataForMatch, testData } from '@ss-link/engine-pokemon-gen4/testing';
import { plugins } from '../apps/desktop/src/plugins';

export async function game(path: string) {
  const identity = await identifyRom(new Uint8Array(readFileSync(path)), path, plugins);
  if (!identity?.match) throw new Error('Ningún motor reconoce la ROM');
  return { ...testData(identity.match), battleContext: dataForMatch(identity.match).battleContext };
}

export function requireSameProgram(first: string, second: string) {
  if (first !== second) throw new Error('Esta prueba necesita dos juegos del mismo programa');
}

export function missingRole(roles: object[]) {
  for (const role of roles) if ('ausente' in role) return String(role.ausente);
}

export class UnavailableTest extends Error {}

export function required<T extends object>(role: T | { ausente: string }): T {
  if ('ausente' in role) throw new UnavailableTest(role.ausente);
  return role;
}

/** Con una sola copia, el compañero simulado juega con el mismo programa. */
export function partnerPath(args: string[]) {
  const index = args.indexOf('--rom-b');
  if (index < 0) return;
  const [, path] = args.splice(index, 2);
  if (!path || path.startsWith('--')) throw new Error('Falta la ROM de --rom-b');
  return path;
}
