# 0059. Canal de retos entre jugadores de la sala

- Fecha: 2026-12-19

## Contexto

Cualquier jugador de la sala puede retar a otro compatible sin formar pareja. Dos personas pueden retarse a la vez. Aceptar exige comprobar de nuevo el saldo y el equipo antes de ocupar ambos juegos.

## Decisión

**friend-panel.challenge**, versión 1. Se usa el remitente de la sala, su anuncio de juego y un anuncio propio por sesión de juego con revisión, compatibilidad, disponibilidad, saldo y número de combatientes. La sala entrega el mensaje al destinatario. El anuncio le devuelve su id de sala para desempatar, porque Network solo enumera a los demás. El resto de los mensajes lleva ambas sesiones, la sesión que coordina y su número de intento.

Un solo reto por jugador, con 30 segundos para contestar. En un cruce coordina el id de sala menor. Ambos aceptan los mínimos de apuesta, EXP y doble. Quien acepta reserva el juego y manda saldo y equipo. Quien coordina reserva el suyo, recorta la apuesta y confirma con su equipo. La aceptación repite las opciones y, en un cruce, la oferta secundaria por si se perdió. La confirmación incluye las opciones finales. Los dos comprueban el acuerdo antes de preparar. El otro prepara y avisa. Quien coordina repite la orden de salida cada segundo hasta recibir el acuse o agotar el plazo de preparación de 30 segundos. Solo arranca al recibir el acuse. Si falla la preparación, se liberan las reservas sin liquidar.

Cada equipo viaja en un único formato explícito (`pk4`, `pk5` o `pk6`, ADR 0015). Reconocer el formato no habilita los retos de X e Y, que dependen de la capacidad del motor. La familia valida cada Pokémon según su generación y el motor comprueba el equipo rival. Cada combate tiene su propia Pipe (ADR 0057). El resultado comunicado sirve para cerrar el transporte. Con los paquetes ya confirmados, el resultado local libera la reserva tras cinco segundos aunque se pierda el remoto. Solo el motor local resuelve la partida (ADR 0058).

Los dos motores pueden terminar en fotogramas distintos. Al liberar la reserva se conserva el transporte del último combate terminado con cada rival de la sesión para confirmar sus reintentos tardíos. Esos datos se descartan sin entregarlos al motor, incluso si ya ha empezado otro combate. Al cambiar de sesión o salir de la sala se olvida ese cierre.

## Alternativas consideradas

- Ampliar el canal de pareja obligaría a mezclar dos reglas de admisión y cambiar un protocolo que ya funciona.
- Arrancar con la primera aceptación permitiría que se jugara con apuestas distintas o que un juego empezara sin que el otro pudiera prepararse.

## Consecuencias

Una versión anterior ignora el canal. La versión común de Pokémon se mantiene. Mientras haya reserva no se aceptan invitaciones de pareja ni se retienen encuentros para compartir. Al desconectarse antes del inicio se cancela. Durante el combate se avisa al motor.
