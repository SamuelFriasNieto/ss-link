/**
 * Los idiomas de la app (ADR 0075). Cada paquete guarda sus textos en `src/texts/<idioma>.ts` y los elige con
 * `texts[locale]`. Al añadir uno aquí, el compilador señala cada paquete al que le falta.
 */
export type Locale = 'es' | 'en' | 'pt-BR' | 'fr';

/** Los dos puntos entre un nombre y lo que se dice de él. En francés llevan delante un espacio duro. */
export const COLON: Readonly<Record<Locale, string>> = { es: ': ', en: ': ', 'pt-BR': ': ', fr: '\u00a0: ' };
