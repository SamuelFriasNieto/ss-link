# 0022. Las familias pueden tener interfaz en src/ui

- Estado: Propuesto
- Fecha: 2026-12-12

## Contexto

La tarjeta de un Pokémon (con la tabla, las estrellas, las barras y la lista del equipo que la abre con el ratón o el teclado) vivía en `src/ui/` de la funcionalidad `status-panel`. Ahora la necesita también el panel de amigos (ADR 0021).

Pero una funcionalidad no puede importar otra (ADR 0003), y React solo se permitía en `apps/*` y en `src/ui/` de una funcionalidad.

## Decisión

- **Una familia puede usar React en `src/ui/`**, y solo ahí. Nunca puede usar plataforma (`node:*`, `electron`…).
  - Lo comprueba `allows()` en `tools/layers/rules.mjs`, con sus tests en `tools/layers/check.test.mjs`.
  - Fuera de `src/ui/`, la familia sigue sin React.
- **`@ss-link/family-pokemon/ui`** exporta la interfaz común a los juegos de la familia:
  - `MonSummary`, la tarjeta, que recibe un `MonCard`: la especie y el detalle, que vale igual para un `PartyMon` propio que para el `details` de un amigo;
  - `PartyList`, la lista de un equipo, con la tarjeta al pasar el ratón o llegar con el teclado.

  La elección entre estrellas y barras es una sola para todas las listas. Se guarda en `localStorage` con la clave que ya usaba la versión publicada (`status-panel.chart`).
- React es dependencia *peer* opcional de la familia: quien solo usa su lógica (motores, la lógica de las funcionalidades) no lo necesita.
- Las clases CSS siguen en la app (`apps/desktop/src/renderer/style.css`), como las de las funcionalidades.

## Alternativas consideradas

- **Un paquete nuevo solo de interfaz** (p. ej. `packages/ui/pokemon`): sería una capa nueva en las reglas, con su sitio y sus dependencias, para unos pocos componentes que son de la familia.
- **Copiar la tarjeta en el panel de amigos:** habría dos copias que mantener a la vez.
- **Ponerla en la app y pasársela a las funcionalidades:** las funcionalidades dependerían de lo que les inyecte la app, para algo que es común a la familia.

## Consecuencias

- Las funcionalidades de la familia comparten la interfaz importando `@ss-link/family-pokemon/ui`. Siguen sin importarse entre ellas.
- La familia sigue funcionando en la web: React también corre ahí.
- Una familia nueva puede tener su `src/ui/` con las mismas reglas.
