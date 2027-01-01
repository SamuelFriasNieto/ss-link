---
name: nueva-funcionalidad
description: Crea el esqueleto de una funcionalidad nueva (un plugin de tipo feature en packages/features/<id>, con lógica en el motor, interfaz React y mensajes tipados) y la registra en la app de escritorio. Úsala cuando el usuario quiera añadir una funcionalidad, un panel, una opción de juego o un plugin nuevo a ss-link, o escriba /nueva-funcionalidad.
---

# Crear una funcionalidad

Una funcionalidad es un plugin (ADR 0002) que vive en `packages/features/<id>`, depende solo de `core` y de familias (nunca de motores ni de otras funcionalidades) y tiene hasta tres partes: `src/logic` (corre en el motor, junto a la memoria), `src/ui` (React, en la ventana) y, opcionalmente, `src/desktop` (lo único que puede usar Node o Electron, ADR 0007).

1. **Antes de crear nada**, comprueba que no existe ya (`packages/features/`) y que no la cubre una capacidad o un motor. Lee `CLAUDE.md` (capas) y el `CLAUDE.md` de `packages/features/status-panel`, que sirve de ejemplo.
2. **Pregunta al usuario solo lo que falte**, una cosa cada vez:
   - qué hace, en una frase (irá al `description` del `package.json` y al `CLAUDE.md` del paquete);
   - el id en kebab-case (p. ej. `estado-discord`); propón uno;
   - qué datos del juego necesita: capacidades existentes (`pokemon.party`, `pokemon.position`…) o nuevas;
   - si necesita algo exclusivo de escritorio (archivos, procesos, Discord…): entonces lleva `--desktop`.
3. **Genera el esqueleto:** `node tools/scaffold/feature.mjs <id> [--desktop]` y después `pnpm install`. Crea el paquete (con `CLAUDE.md`, mensajes, lógica de ejemplo con su test y un componente React) y lo registra en `apps/desktop/src/plugins.ts`, `apps/desktop/src/renderer/features.ts` y `apps/desktop/package.json`. Su interfaz queda en la columna de la derecha, justo antes de la sala: el sitio se cambia en `COLUMN` (de arriba abajo), `IN_HERE` (dentro de «Dónde estás») o `IN_ROOM` (dentro de la sala), en `features.ts`.
4. **Desarrolla con TDD** sobre el esqueleto:
   - la lógica declara en `requires` las capacidades que usa y en `requiresPorts` los puertos; si falta alguno, la sesión la desactiva sin romper las demás;
   - el contrato entre lógica e interfaz es `src/messages.ts`;
   - borra el ejemplo de "cada 60 fotogramas" cuando ya no sirva y pon al día el `CLAUDE.md` del paquete.
5. **Si necesita datos o servicios nuevos** (una capacidad o un puerto nuevos llevan ADR con `/adr` en el mismo cambio):
   - una **capacidad** nueva (un dato del juego, p. ej. las medallas) es contrato de la familia: se define en `packages/families/<familia>/src/capabilities.ts` y la implementan los motores;
   - un **puerto** que solo usa esta funcionalidad (Discord, archivos…) es suyo (ADR 0007): defínelo con `defineKey` (solo tipos) en `src/logic` y decláralo en `requiresPorts`; implementa su adaptador en `src/desktop` (genera con `--desktop`) y regístralo con `ports.set(...)` en `apps/desktop/src/engine/host.ts`, donde se crean los demás puertos. Donde no haya adaptador (p. ej. en el navegador) la funcionalidad aparece como no disponible;
   - solo un puerto que compartan varias funcionalidades va al núcleo (`packages/core/src/ports.ts`).
6. **Pon al día el mapa** con `pnpm architecture` y mete `tools/architecture/snapshot.txt` en el commit: un paquete nuevo cambia la arquitectura.
7. **Comprueba** `pnpm format:check && pnpm lint && pnpm typecheck && pnpm test && pnpm build` y prueba la app (`pnpm --filter @ss-link/desktop start`). Haz commit. Al publicar la rama, un paquete nuevo **siempre** pasa por el `revisor` completo (la puerta del push te lo pedirá).
