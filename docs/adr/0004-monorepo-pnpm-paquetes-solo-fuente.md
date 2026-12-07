# 0004. Monorepo pnpm con paquetes solo-fuente

- Estado: Aceptado
- Fecha: 2026-12-07

## Contexto

Cada plugin y adaptador debe ser una unidad con límites físicos y contexto propio (bueno también para los agentes).

## Decisión

Monorepo con pnpm workspaces (`packages/*`, `apps/*`, `tools`). Los paquetes son **solo-fuente**: su `package.json` exporta archivos `.ts` que resuelven directamente Vitest, `tsc` y esbuild; no se compilan uno a uno. Solo las apps se empaquetan (esbuild). Sin Nx ni Turborepo mientras los filtros de pnpm basten.

## Alternativas consideradas

- **Un único paquete con carpetas por capa**: límites más fáciles de saltar; extraer un plugin después cuesta.
- **Nx**: demasiada herramienta para el tamaño del equipo.
- **Compilar cada paquete a `dist/`**: más configuración y tiempos de build sin beneficio mientras no se publiquen paquetes.

## Consecuencias

Cada paquete declara sus dependencias y pnpm impide usar las no declaradas. Si algún día se publica un paquete, habrá que añadirle compilación.
