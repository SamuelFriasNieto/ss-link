---
name: adr
description: Crea un ADR (registro de decisión de arquitectura) numerado en docs/adr/ a partir de la plantilla. Úsala cuando un cambio añade o modifica un puerto o una capacidad, las reglas de capas, una dependencia externa de peso, el formato o protocolo de red, un tipo de plugin, o cambia una decisión ya registrada; también cuando el revisor diga que falta un ADR o el usuario pida registrar una decisión.
---

# Crear un ADR

1. **Comprueba si ya existe** uno sobre el tema en `docs/adr/` (léelos por título). Si la decisión cambia uno existente, el nuevo lo sustituye: en el viejo, cambia el estado a `Sustituido por NNNN`.
2. **Reúne lo necesario.** Saca de la conversación y del código lo que puedas; pregunta al usuario solo lo que falte, una cosa cada vez:
   - el título (corto, en español, que diga qué se decide);
   - el contexto (qué obliga a decidir);
   - la decisión;
   - las alternativas consideradas y por qué no;
   - las consecuencias.
3. **Crea el archivo:** `node tools/adr/next.mjs "<título>"`. Imprime la ruta del ADR creado desde la plantilla, con el número siguiente y estado `Propuesto`.
4. **Rellena las secciones** en español, breves y concretas, con los nombres reales de paquetes, puertos o capacidades.
5. **Estado:** déjalo en `Propuesto`. Pasa a `Aceptado` solo cuando el usuario lo confirme.
6. **Incluye el ADR en el mismo commit** que el cambio que lo implementa.
