# 0040. Formato de red de los combates en pareja

- Estado: Propuesto (0047 amplía `here` con el nivel de los participantes)
- Fecha: 2026-12-14

## Contexto

En un combate en pareja (ADR 0038), el juego de cada uno manda paquetes al del otro como si estuvieran conectados por cable. Hay que llevarlos por la sala:

- **En orden, y en el mismo orden para los dos.** El juego del retado lo decide todo; si recibe los paquetes en otro orden que el del compañero, los dos combates se separan.
- **Sin perder ninguno** en un corte corto de la conexión.
- **Sin pasar de 40 mensajes por segundo y jugador** entre todos los canales (ADR 0014). A 4×, el juego produce paquetes en unos 18 fotogramas de cada segundo.
- **Ni de 16 KiB por mensaje.** El paquete más grande del juego, un equipo, ocupa 1424 bytes.

## Decisión

**Un canal propio, `friend-panel.battle`,** como la pareja (ADR 0031): una app anterior no lo tiene y no ve nada. Solo se habla con la pareja mutua que está en la sala. Mensajes con `v: 1`, validados enteros o descartados:

- `ready`: si puedo unirme a tus combates, en cuál estoy y, si no puedo por algo que dura, por qué (`why`, hasta 80 caracteres sin ocultos; el panel lo enseña). Se manda cuando cambia y al aparecer la pareja. Si llega el primero de alguien, se le contesta con el propio: el suyo pudo llegar antes de que su juego se conociera, y entonces se descartó.
- `invite`: me ha retado un entrenador (uno o dos, con sus nombres de hasta 16 letras), con un número de combate de hasta 16 letras y cifras y, si se sabe, el escenario de mi combate (`scene`, de 0 a 0xFFFF).
- `answer`, `here` (el compañero está listo en su mapa) y `over` (ya no hay combate).
- `data`: paquetes del juego, cada uno `[de quién, tipo, datos en base64]`, de hasta 1500 bytes y 12 KiB por mensaje. Lleva `n`, el número de su primer paquete, y `ack`, cuántos ha recibido del otro.

**El retado pone el orden.** Lo suyo y lo que le llega del compañero va a los dos juegos en la misma fila, y el compañero recibe la fila entera. Por eso, si el compañero se va, al retado no le falta nada para seguir.

**Como mucho 12 mensajes por segundo** por este canal, agrupando paquetes. Lo no confirmado se guarda: tras 3 s sin confirmación, o al volver la pareja, vuelve a la cola y sale agrupado y al mismo ritmo. Como `n` cuenta paquetes y no mensajes, se reagrupa como haga falta, y lo repetido se descarta.

**Lo que llega se vuelve a comprobar en el motor** (`isSafe`): tipos de un combate, tamaño exacto y equipos que se descifren enteros. Si algo no cuadra, el juego da al otro por ido (`DuoBattle.alone()`), y el panel se lo dice con `over` y deja de pasarle nada. Una invitación repetida estando ocupado se contesta una sola vez.

**Un corte de menos de 20 s** solo se nota como una espera; pasado ese tiempo, el otro se ha ido.

## Alternativas consideradas

- **Un mensaje por paquete:** pasaría del límite del servidor a 4×.
- **Mandar solo lo que elige cada uno y calcular el combate en los dos:** es el enfoque 2 del ADR 0038, descartado.
- **Numerar los mensajes:** lo que no se confirmara habría que repetirlo de golpe, mensaje a mensaje. Tras 15 s de corte serían más de cien seguidos, y el servidor echaría al jugador.
- **Que cada uno mande al otro y que cada juego ordene:** los dos juegos podrían ver los paquetes en otro orden.

## Consecuencias

- Medido con dos juegos y el servidor de salas local: 12 mensajes por segundo en el combate, y como mucho 16 tras un corte de 15 s, sumando todos los canales.
- Una app sin combates en pareja no recibe nada: no manda `ready`.
- `tools/duo-battle` lo comprueba con los casos `sala`, `sala-corte` y `sala-corte-15`.
