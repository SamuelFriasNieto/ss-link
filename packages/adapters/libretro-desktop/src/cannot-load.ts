import type { Locale } from '@ss-link/core';
import { win32 } from 'node:path';
import { texts } from './texts';

/** Qué es cada aviso del núcleo, que habla en inglés y para quien lo conoce, y qué se le explica al jugador. El orden cuenta. */
const REASONS = [
  { says: /Vulkan/, code: 'NO_VULKAN', text: 'noVulkan' },
  { says: /encrypted|must be decrypted/, code: 'ROM_ENCRYPTED', text: 'encrypted' },
  { says: /SSE4\.2/, code: 'OLD_CPU', text: 'oldCpu' },
] as const;

/**
 * Un error con dos lectores: el texto es para quien juega; en `cause`, el motivo en un código y con las palabras de
 * origen, que es lo que llega a las estadísticas (ADR 0079, docs/estadisticas.md).
 */
const explained = (text: string, code: string, original: string) => new Error(text, { cause: Object.assign(new Error(original), { code }) });

/** Por qué no carga una ROM. `message`: lo último que ha dicho el núcleo. */
export function refusal(rom: string, message: string | null, locale: Locale): Error {
  const t = texts[locale];
  const reason = message && REASONS.find((r) => r.says.test(message));
  return reason ? explained(t[reason.text], reason.code, message) : explained(t.cannotLoad(rom), 'ROM_REJECTED', message ?? 'sin motivo del núcleo');
}

/** Por qué no se abre un núcleo que sí está: casi siempre lo impide Windows, porque no va firmado. */
export function blocked(dllPath: string, err: unknown, locale: Locale): Error {
  return explained(texts[locale].blocked(win32.basename(dllPath)), 'CORE_BLOCKED', err instanceof Error ? err.message : String(err));
}
