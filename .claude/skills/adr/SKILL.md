---
name: adr
description: Crea o edita un ADR (registro de decisión de arquitectura) en docs/adr/. Úsala cuando un cambio cumple el criterio de «Cuándo hace falta un ADR» de CLAUDE.md (puerto o capacidad nuevos o incompatibles, reglas de capas, dependencia de peso, protocolo de red nuevo o incompatible, tipo de plugin, decisión con alternativas descartadas) o cambia una decisión ya registrada; también cuando el revisor diga que falta un ADR o el usuario pida registrar una decisión.
---

# Crear un ADR

1. **Comprueba si ya existe** uno sobre el tema en `docs/adr/` (léelos por título).
   - Si la decisión lo precisa o lo amplía: **edita ese ADR** para que diga cómo es ahora, y salta al paso 6.
   - Si lo sustituye entero: escribe el nuevo (sigue abajo), cuenta en su contexto qué sustituye, **borra el viejo** y pasa sus citas (código, `CLAUDE.md`, otros ADRs) al nuevo: `git grep -n 'ADR NNNN'`.
2. **Reúne lo necesario.** Saca de la conversación y del código lo que puedas; pregunta al usuario solo lo que falte, una cosa cada vez:
   - el título (corto, en español, que diga qué se decide);
   - el contexto (qué obliga a decidir);
   - la decisión;
   - las alternativas consideradas y por qué no;
   - las consecuencias.
3. **Crea el archivo:** `node tools/adr/next.mjs "<título>"`. Imprime la ruta del ADR creado desde la plantilla, con el número siguiente y la fecha de hoy.
4. **Rellena las secciones** en español, breves y concretas, con los nombres reales de paquetes, puertos o capacidades.
5. **Sin estado:** el ADR vale cuando se une a `main`; hasta entonces se discute en el PR.
6. **Incluye el ADR en el mismo commit** que el cambio que lo implementa.
