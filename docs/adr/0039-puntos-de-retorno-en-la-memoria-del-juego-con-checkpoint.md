# 0039. Puntos de retorno en la memoria del juego con checkpoint

- Estado: Propuesto
- Fecha: 2026-12-14

## Contexto

En un combate en pareja (ADR 0038) lo decide todo el juego del retado. Si se va a mitad, el del compañero no puede acabarlo. Cerrarlo desde dentro funciona con el combate en marcha, pero durante la entrada, unos 20 segundos, el juego se cuelga: libera cosas que aún no ha creado.

## Decisión

**El puerto `Memory` gana `checkpoint()`**: guarda este momento del juego en la memoria del PC y devuelve cómo volver a él. El compañero guarda uno justo antes de unirse y, si el retado se va, vuelve a su mapa con todo como estaba.

**No es un estado de guardado** (ADR 0025): no se escribe en disco, no lo ve el jugador y solo sirve para deshacer algo que se ha empezado y no puede acabar. Los estados los siguen guardando y cargando la app, nunca una funcionalidad.

## Alternativas consideradas

- **Cerrar el combate con el mensaje del propio juego:** se cuelga si el combate no ha terminado de montarse.
- **Que el compañero pase a decidir:** el juego lo permite antes de la primera orden, pero no después, porque no tiene el estado del combate.
- **Pedir a la app que cargue un estado:** tendría que saber de combates, y mezclaría los estados del jugador con esto.

## Consecuencias

- Comprobado con el juego real: el retado se va en cuatro momentos distintos, desde antes de empezar hasta en pleno combate, y el compañero vuelve a su mapa y puede seguir.
- Son unos 18 MB y 26 ms al guardar, una vez por combate.
- El tiempo de juego del compañero retrocede lo que haya durado el combate.
- Quien implemente `Memory` en otra plataforma puede devolver null: no se podrá ser el compañero.
