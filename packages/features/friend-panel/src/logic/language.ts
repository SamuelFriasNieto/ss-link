// Los motivos que un juego le cuenta a otro viajan ya escritos, y muchos nacen en el motor: no se pueden traducir al llegar.
// Por eso va con ellos su idioma (ADR 0075): si es el tuyo, se enseñan; si no, un motivo general en el tuyo.
import type { Locale } from '@ss-link/core';

/** El idioma que se manda con un motivo. Puede ser uno que esta app aún no conozca: eso no estropea el mensaje. */
export const isLanguage = (x: unknown): x is string => typeof x === 'string' && /^[a-zA-Z0-9-]{2,16}$/.test(x);

/** Si un texto en ese idioma se puede enseñar tal cual. Una app anterior no lo dice, y solo habla español. */
export const isMine = (language: string | undefined, locale: Locale): boolean => (language ?? 'es') === locale;
