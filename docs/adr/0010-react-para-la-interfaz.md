# 0010. React para la interfaz

- Estado: Aceptado
- Fecha: 2026-12-07

## Contexto

Muchos plugins aportarán paneles a la interfaz y los desarrollarán agentes de IA.

## Decisión

La interfaz (apps y `src/ui/` de las funcionalidades) usa React. El estado global, si hace falta, se decidirá en su propio ADR.

## Alternativas consideradas

- **DOM sin framework (fase 1)**: no escala con muchos paneles.
- **Svelte o Solid**: más ligeros, pero los agentes los conocen peor.

## Consecuencias

Los componentes de los plugins se prueban con React Testing Library en jsdom.
