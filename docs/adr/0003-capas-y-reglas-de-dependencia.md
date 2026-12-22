# 0003. Capas y reglas de dependencia

- Fecha: 2026-12-07

## Contexto

Con muchos colaboradores y agentes, unos límites que solo existen en un documento se acaban saltando.

## Decisión

Capas y dependencias permitidas:

```
core                 ← nada
systems/<consola>    → core
families/<familia>   → core
engines/<motor>      → core, systems/*, families/*
features/<función>   → core, families/*   (nunca engines/*, nunca otras features)
adapters/<adaptador> → core (+ bibliotecas de plataforma)
apps/<app>           → todo (raíz de composición)
```

APIs de plataforma (`node:*`, `electron`, `koffi`) solo en `adapters/*`, `apps/*` y `src/desktop/` de una funcionalidad. React/DOM solo en `apps/*` y `src/ui/` de una funcionalidad. Ninguna importación relativa sale de su paquete. Lo comprueba `tools/layers` dentro de `pnpm lint`.

Solo las herramientas de `tools/` y los tests pueden importar la entrada `/testing` de un motor o una familia. Así la app no carga las órdenes que preparan una partida para las pruebas.

## Alternativas consideradas

- **`eslint-plugin-boundaries` o `dependency-cruiser`**: configuración extensa y difícil de probar; un script propio con tests es más simple para estas reglas.

## Consecuencias

Romper una regla falla el lint y bloquea el commit. Cambiar `tools/layers/rules.mjs` es cambiar un contrato: necesita ADR y revisión.
