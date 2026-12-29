# 0004. Monorepo pnpm con paquetes solo-fuente

- Fecha: 2026-12-07

## Contexto

Cada plugin y adaptador debe ser una unidad con límites físicos y contexto propio (bueno también para los agentes).

## Decisión

Monorepo con pnpm workspaces (`packages/*`, `apps/*`, `tools`). Los paquetes son **solo-fuente**: su `package.json` exporta archivos `.ts` que resuelven directamente Vitest, `tsc` y esbuild; no se compilan uno a uno. Solo las apps se empaquetan (esbuild).

**Turborepo** lanza `typecheck`, `test` y `build` (`turbo.json`, con `tools/harness/turbo.mjs`), y se salta los tipos y los tests que ya pasaron con los mismos archivos. pnpm sigue instalando y Vitest sigue corriendo los tests.

- **Siempre se comprueba el repositorio entero.** La puerta del commit, `pnpm ready` y la CI piden lo mismo, y es la caché la que evita repetir. Antes, la puerta elegía los paquetes afectados con un filtro de pnpm que en un worktree dentro del repositorio no encontraba ninguno: solo pasaba el lint (#541).
- **Un paquete se repite si cambia él o cualquiera de los que usa.** La tarea `transit` no ejecuta nada: solo lleva los cambios de un paquete a los que dependen de él, porque sin compilar cada paquete no hay otra cosa que los una.
- **Lo que un paquete lee fuera de su carpeta se declara** en `turbo.json`. Un test de `tools/harness` busca esas rutas en el código y falla si falta alguna. Lee texto, así que una ruta que llega de otro archivo se le escapa.
- **Lo que no se puede declarar bien no se guarda:** los tests de `tools` y de `apps/site`, que miran el repositorio entero, y los `build`, que tardan un segundo.
- **La caché es local**, compartida entre los worktrees de un mismo equipo. La CI empieza siempre sin ella y es la que decide. La telemetría va apagada.

## Alternativas consideradas

- **Un único paquete con carpetas por capa**: límites más fáciles de saltar; extraer un plugin después cuesta.
- **Nx**: demasiada herramienta para el tamaño del equipo.
- **Seguir solo con los filtros de pnpm**: no recuerdan lo que ya pasó, y un filtro que no encuentra nada da el visto bueno sin mirar.
- **moon**: su ventaja es mezclar lenguajes, y aquí todo es TypeScript.
- **Guardar la caché en la CI**: una entrada equivocada daría por bueno un PR roto.
- **Compilar cada paquete a `dist/`**: más configuración y tiempos de build sin beneficio mientras no se publiquen paquetes.

## Consecuencias

Cada paquete declara sus dependencias y pnpm impide usar las no declaradas. Si algún día se publica un paquete, habrá que añadirle compilación.

Con 26 paquetes y 8 hilos, tipos y tests tardan unos 45 s sin caché y unos 6 s si nada ha cambiado; un cambio en `core` sigue repitiéndolo casi todo.
