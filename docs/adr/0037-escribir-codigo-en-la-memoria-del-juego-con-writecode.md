# 0037. Escribir código en la memoria del juego con writeCode

- Estado: Propuesto
- Fecha: 2026-12-14

## Contexto

Los combates en pareja (`docs/superpowers/specs/2026-12-14-combates-en-pareja-design.md`) necesitan cambiar unas pocas funciones del juego. `Memory.write` no sirve si el juego ya las ha ejecutado: melonDS traduce el código y guarda la traducción, y escribir desde fuera no la tira (ADR 0021). Con el juego real, tres de las funciones que hay que cambiar ya se habían ejecutado.

## Decisión

**El puerto `Memory` gana `writeCode(region, pieces)`**: escribe varios trozos y el juego ejecuta lo nuevo desde ese momento. Todos o ninguno: si uno no cabe, o si el emulador no puede, devuelve false y la memoria queda como estaba.

**En escritorio, escribe, guarda un estado y lo carga al momento.** Cargar un estado tira todas las traducciones. El juego sigue en el mismo punto.

## Alternativas consideradas

- **Un parche en nuestro núcleo** (ADR 0032) que tire solo esas traducciones: sin pausa, pero es otra versión del núcleo que compilar, publicar y mantener. Queda como mejora si la pausa molesta: el puerto no cambiaría.
- **Escribir antes de que el juego ejecute nada:** el código del juego llega comprimido a la memoria y se ejecuta enseguida, y no valdría al cargar un estado.
- **No tocar código:** las funciones de comunicación del juego leen estructuras de la conexión inalámbrica que no existen sin conexión.

## Consecuencias

- Cuesta unos 55 ms (medido con SoulSilver España). Vale para una preparación, nunca para cada fotograma.
- Lo que se cambia viaja dentro de los estados de guardado que se hagan después. Quien lo use tiene que reconocer lo suyo al cargar uno.
- `write-code.test.ts` lo comprueba con el núcleo real. Si falla al subir de versión, es que cargar un estado ya no tira las traducciones.
- Quien implemente `Memory` en otra plataforma (ADR 0007) puede devolver false: lo que dependa de esto se desactiva.
