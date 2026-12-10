# 0002. Plugins propios registrados al compilar

- Estado: Aceptado
- Fecha: 2026-12-07

## Contexto

Queremos añadir juegos y funcionalidades sin tocar el núcleo. Los plugins los escribe el equipo.

## Decisión

Los plugins son paquetes del repositorio y se registran en una lista fija en la raíz de composición de cada app (`apps/*/src/plugins.ts`). No se cargan plugins de terceros en tiempo de ejecución. Los contratos (puertos y capacidades) son explícitos y estables, para poder abrirlo a terceros en el futuro.

## Alternativas consideradas

- **Plugins de terceros en tiempo de ejecución**: exige carga dinámica, una API versionada que no se pueda romper y aislamiento de seguridad. Demasiado coste para el tamaño actual.

## Consecuencias

Los plugins pueden fiarse unos de otros y una API que cambia solo rompe código propio. Abrir a terceros será un ADR nuevo.
