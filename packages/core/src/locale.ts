/**
 * Los idiomas de la app (ADR 0075). Cada paquete guarda sus textos en `src/texts/<idioma>.ts` y los elige con
 * `texts[locale]`. Al añadir uno aquí, el compilador señala cada paquete al que le falta.
 */
export type Locale = 'es' | 'en' | 'pt-BR';
