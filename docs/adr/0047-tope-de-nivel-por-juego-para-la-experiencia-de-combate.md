# 0047. Tope de nivel por juego para la experiencia de combate

- Estado: Propuesto
- Fecha: 2026-12-19

## Contexto

El tope depende del progreso local. El juego reparte la experiencia normal y el motor
la de pareja. Una sola entrega puede hacer subir varios niveles (#51, #60, #72).

## Decisión

La familia Pokémon declara la capacidad opcional `LEVEL_CAP` (`pokemon.level-cap`).
El motor recibe el desfase o null y devuelve el líder, su nivel y el tope efectivo.
La funcionalidad de experiencia recuerda la elección por ROM en el almacenamiento
local. No cambia la red ni se escribe la preferencia en la partida.

HG/SS lee las medallas y las curvas de la ROM. En `Task_GetExp` comprueba el nivel
antes de conceder EVs y recorta la cantidad final. En pareja `Gains` descuenta
lo ya concedido en el combate. En ambos casos conserva el reparto original.

## Alternativas consideradas

Cambiar solo la comparación permite rebasar el tope. Modificar la subida de nivel
general afectaría también a los Caramelos Raros y a la Guardería.

## Consecuencias

Cada motor aporta su tabla y sus reglas de esfuerzo. Sin capacidad se oculta
la opción. Hay que comprobar las huellas y las dos rutas de experiencia por separado.
