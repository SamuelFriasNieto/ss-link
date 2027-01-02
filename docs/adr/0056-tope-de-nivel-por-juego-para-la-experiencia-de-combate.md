# 0056. Tope de nivel por juego para la experiencia de combate

- Fecha: 2026-12-19

## Contexto

El tope depende del progreso local. El juego reparte la experiencia normal y el motor
la de pareja. Una sola entrega puede hacer subir varios niveles (#51, #60, #72).

## Decisión

La familia Pokémon declara la capacidad opcional `LEVEL_CAP` (`pokemon.level-cap`).
El motor recibe el desfase o null y devuelve el líder, su nivel y el tope efectivo.
La funcionalidad de experiencia recuerda la elección por ROM en el almacenamiento
local. No cambia la red ni se escribe la preferencia en la partida.

El motor de la 4.ª generación lee las medallas de la partida y las curvas de la ROM. El tope va por cuántas
medallas hay, no por cuáles: cada programa trae su lista de líderes, en el orden en que se les vence. En Platino,
con las ocho, espera Cintia (Nv. 62), sin parar en el Alto Mando, igual que Lance en HG/SS. En Diamante, Cintia (Nv. 66). En `Task_GetExp` comprueba el nivel
antes de conceder EVs y recorta la cantidad final. En pareja `Gains` descuenta
lo ya concedido en el combate. En ambos casos conserva el reparto original.

En Blanco y Negro la tabla es la de sus ocho líderes y, con las ocho medallas, Ghechis (Nv. 54). El recorte va en la
misma función que calcula la experiencia, antes de los EVs: quien ya está en el tope no gana ninguno (ADR 0044).

En X e Y la tabla es la de sus ocho líderes y, con las ocho medallas, Dianta (Nv. 68). El recorte va donde el juego
entrega la suma de todos los rivales, no donde calcula lo de cada uno: contra una horda, cada parte cabría en el tope y
la suma no. A quien se queda sin nada el juego tampoco le da EVs.

En Esmeralda la tabla es la de sus ocho líderes y, con las ocho medallas, Plubio (Nv. 58), sin parar en el Alto Mando. El
recorte va en la función que reparte la experiencia, con la cantidad ya calculada y antes de decirla: quien ya está en el
tope no gana nada, tampoco esfuerzo.

## Alternativas consideradas

Cambiar solo la comparación permite rebasar el tope. Modificar la subida de nivel
general afectaría también a los Caramelos Raros y a la Guardería.

## Consecuencias

Cada motor aporta su tabla y sus reglas de esfuerzo. Sin capacidad se oculta
la opción. Hay que comprobar las huellas y las dos rutas de experiencia por separado.
