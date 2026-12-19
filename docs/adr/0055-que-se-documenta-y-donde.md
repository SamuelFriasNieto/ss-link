# 0055. Qué se documenta y dónde

- Fecha: 2026-12-19

## Contexto

En doce días el repositorio juntó 52 ADRs, 19 diseños y 4 planes: unas 9.600 líneas de documentación. Los diseños y los planes, una vez implementados, ya no los leía nadie. Alguno contradecía lo que hace el harness hoy (el del harness explicaba la revisión en el commit, que el ADR 0034 llevó al push), y aun así `CLAUDE.md` lo enlazaba para los agentes. Muchos ADRs eran el detalle de un formato o de una funcionalidad, y se iban encadenando («Precisado por…», «modificado por…»): para saber cómo es algo había que leer varios. Además, cuatro números estaban repetidos, porque dos ramas cogían el mismo siguiente, y quince ADRs seguían en «Propuesto» después de unirse a `main`.

Los ADRs sí se usan: el código los cita unas 480 veces para explicar por qué algo es como es.

## Decisión

- **Un ADR solo para lo que el código no explica por sí mismo:**
  - un puerto o una capacidad nuevos, o un cambio que obliga a cambiar a quien los usa;
  - las reglas de capas;
  - una dependencia externa de peso;
  - un protocolo de red nuevo, o un cambio incompatible de uno (el que sube su versión);
  - un tipo de plugin nuevo;
  - una decisión con alternativas descartadas que alguien desharía sin conocerlas (por ejemplo, «cargar un estado no escribe la partida»).
- **Sin ADR:** un campo opcional en una capacidad o en un mensaje, cómo funciona una funcionalidad, el detalle de una implementación. Eso va en el comentario del tipo o de la función, en el `wire.ts` del formato o en el `CLAUDE.md` del paquete.
- **Se edita el ADR que hay en vez de encadenar otro.** Si una decisión precisa o amplía un ADR, se cambia ese ADR para que diga cómo es ahora. Si lo sustituye entero, el nuevo lo cuenta en su contexto y el viejo se borra, con sus citas pasadas al nuevo. Lo anterior queda en el historial de git.
- **Sin estado.** Un ADR que está en `main` vale. Mientras se discute, vive en su rama y en su PR. La plantilla y `tools/adr/next.mjs` ya no ponen el campo «Estado».
- **Los diseños y los planes no se guardan en el repositorio.** Lo grande o de contrato se diseña por escrito en el issue, o en un comentario suyo, y se acuerda allí; `/trabajar-issue` ya lo lee. Lo que siga valiendo después de implementarlo pasa al ADR, al `CLAUDE.md` del paquete o al código. `docs/superpowers/`, donde dejan los suyos las skills, está en `.gitignore`.
- **Cada número, una sola vez.** `tools/harness/repo.test.mjs` falla si dos ADRs comparten número, si el título no lleva el número del archivo o si alguno tiene estado.

En este cambio se borran los diseños, los planes y los ADRs ya sustituidos (0012, 0045 y 0046). Además, se renumeran los repetidos: 0021 «El detalle de la tarjeta…» pasa a 0051, 0022 «Las familias pueden tener interfaz…» a 0052, 0032 «Un jefe espera…» a 0053 y 0050 «Se retiran los agentes autónomos» a 0054. Las citas del código y de los demás ADRs se cambian con ellos.

## Alternativas consideradas

- **ADRs inmutables, con los sustituidos marcados**: es la práctica habitual, pero aquí quien más los lee es un agente, que distingue mal lo que vale de lo que fue. Lo anterior ya lo guarda git.
- **Dejar los diseños en `docs/` marcados como implementados**: seguirían ocupando y quedándose viejos sin que nadie lo vea.
- **Juntar ya cada cadena de ADRs en uno por tema** (velocidad y sonido; amigos en el mapa; historia compartida; formato del equipo): queda para otro cambio, porque toca muchas citas del código.

## Consecuencias

- Habrá menos ADRs nuevos, y más cortos. Lo que hay en `docs/adr/` es lo que vale.
- Las decisiones intermedias ya no están en el árbol: hay que buscarlas en git o en los PRs.
- Si dos ramas abiertas crean un ADR con el mismo número, el test falla en la integración continua del PR de la segunda, en cuanto la primera está en `main`, y esa tiene que renumerar el suyo. Si las dos se unen sin volver a pasar la CI, falla en `main`, y hasta que se arregle la app no se publica, porque *Publicar* también pasa los tests.
