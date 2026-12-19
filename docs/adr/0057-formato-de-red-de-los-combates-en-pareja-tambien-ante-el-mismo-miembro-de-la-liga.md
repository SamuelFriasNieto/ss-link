# 0057. Formato de red de los combates en pareja, también ante el mismo miembro de la Liga

- Fecha: 2026-12-19
- Sustituye a: 0040 (lleva todo lo suyo). Ampliado por 0047 (`here.level`) y 0050 (los salvajes en pareja).

## Contexto

En un combate en pareja (ADR 0038), el juego de cada uno manda paquetes al del otro como si estuvieran conectados por cable. Hay que llevarlos por la sala:

- **En orden, y en el mismo orden para los dos.** El juego del retado lo decide todo. Si recibe los paquetes en otro orden que el del compañero, los dos combates se separan.
- **Sin perder ninguno** en un corte corto de la conexión.
- **Sin pasar de 40 mensajes por segundo y jugador** entre todos los canales (ADR 0014). A 4×, el juego produce paquetes en unos 18 fotogramas de cada segundo.
- **Ni de 16 KiB por mensaje.** El paquete más grande del juego, un equipo, ocupa 1424 bytes.

**La Liga en pareja** (#50, #62, #94) añade un caso: los dos ante el mismo miembro del Alto Mando o ante Lance. Cada juego lo ha retado en su propia Liga, y la victoria tiene que contar en las dos partidas. A quien se une desde el mapa no se le puede dar (ADR 0053): su juego no pone la marca del miembro ni, con Lance, pasa por el Salón de la Fama. Solo cuenta si el combate que gana es el que lanzó su propio guion. Hasta ahora, dos juegos retados a la vez peleaban cada uno el suyo. Además:

- Hay que elegir quién decide, con lo que saben los dos: decide el juego de quien aún no ha ganado la Liga. Si la han ganado los dos o ninguno, decide el del que llegó primero (#50).
- Las dos invitaciones pueden cruzarse por la red.
- Una app anterior no sabe nada de esto, y no puede quedarse colgada.

## Decisión

**Un canal propio, `friend-panel.battle`,** como la pareja (ADR 0031): una app anterior no lo tiene y no ve nada. Solo se habla con la pareja mutua que está en la sala. Mensajes con `v: 1`, validados enteros o descartados:

- `ready`: si puedo unirme a tus combates, en cuál estoy y, si no puedo por algo que dura, por qué (`why`, hasta 80 caracteres sin ocultos; el panel lo enseña). Se manda cuando cambia y al aparecer la pareja. Si llega el primero de alguien, se le contesta con el propio: el suyo pudo llegar antes de que su juego se conociera, y entonces se descartó.
- `invite`: me ha retado un entrenador (uno o dos, con sus nombres de hasta 16 letras), con un número de combate de hasta 16 letras y cifras y, si se sabe, el escenario de mi combate (`scene`, de 0 a 0xFFFF).
  - Con `seat` (hasta 16 de `[a-z0-9-]`), el contrario reta a cada uno en su propio juego, como un miembro de la Liga. En HG/SS es `league-will`, `league-koga`, `league-bruno`, `league-karen` o `league-lance`.
  - `cleared: true` dice que mi partida ya lo ha superado (ha ganado la Liga). Solo va con `seat`, y nunca con unos salvajes.
- `answer`, `here` (el compañero está listo en su mapa; con `level`, de 1 a 100, el nivel de los suyos que luchan, para la dificultad, ADR 0047) y `over` (ya no hay combate).
- `data`: paquetes del juego, cada uno `[de quién, tipo, datos en base64]`, de hasta 1500 bytes y 12 KiB por mensaje. Lleva `n`, el número de su primer paquete, y `ack`, cuántos ha recibido del otro.

**El retado pone el orden.** Lo suyo y lo que le llega del compañero va a los dos juegos en la misma fila, y el compañero recibe la fila entera. Por eso, si el compañero se va, al retado no le falta nada para seguir.

**Como mucho 12 mensajes por segundo** por este canal, agrupando paquetes. Lo no confirmado se guarda: tras 3 s sin confirmación, o al volver la pareja, vuelve a la cola y sale agrupado y al mismo ritmo. Como `n` cuenta paquetes y no mensajes, se reagrupa como haga falta, y lo repetido se descarta.

**Lo que llega se vuelve a comprobar en el motor** (`isSafe`): tipos de un combate, tamaño exacto y equipos que se descifren enteros. Si algo no cuadra, el juego da al otro por ido (`DuoBattle.alone()`), y el panel se lo dice con `over` y deja de pasarle nada. Una invitación repetida estando ocupado se contesta una sola vez.

**Un corte de menos de 20 s** solo se nota como una espera; pasado ese tiempo, el otro se ha ido.

### Los dos ante el mismo miembro de la Liga

**La capacidad `DUO_BATTLE` (`families/pokemon`) se amplía, sin romper a quien no la usa:**

- `DuoChallenge.seat?`: el contrario que reta a cada uno en su juego. Es una clave del motor, y la funcionalidad solo la compara.
- `DuoChallenge.cleared?`: con `seat`, si esta partida ya lo ha superado.
- `fightBeside?(lead)`: el combate que espera pasa a ser el del **compañero retenido**, en el combate de la pareja. Lo decide el juego de la pareja, y este cuenta en su partida como si lo hubiera ganado a solas. Es opcional (ADR 0009): con un motor que no la tiene, cada uno pelea el suyo.

**Quién decide** lo calcula cada lado con la misma regla, y los dos llegan a lo mismo:

1. si solo uno ha ganado la Liga, decide el otro;
2. si no, decide el que llegó primero: aquel cuya invitación con ese `seat` ya tenía el otro al ser retado;
3. si las dos invitaciones se cruzan, vale la de número de combate menor, como con los salvajes (ADR 0050).

**Cómo se hace, sin mensajes nuevos:**

- Quien no decide contesta `answer` con `yes` a la invitación del que decide y llama a `fightBeside`, **sin preguntar a la persona**: los dos han elegido hablar con el miembro. Cuando su juego está listo, manda `here`, como un compañero cualquiera.
- Si el que decide llegó el segundo, su juego deja sin contestar la invitación del otro y manda la suya, con `seat`. El otro está retado ante el mismo `seat`, la recibe y hace lo de arriba.
- Mientras la pareja espera ante el mismo `seat`, su `ready.battle` no la cuenta como ocupada.

**En HG/SS** (`engines/pokemon-hgss`), el miembro sale del número de entrenador del combate retenido (`duo-battle/league.ts`, de pret, con el normal y el de revancha). `cleared` es `FLAG_GAME_CLEAR`.

- El compañero retenido (`Duel`, `asBeside`) convierte su propio combate como el retado, pero en el lado 1. Su `Task_StartEncounter` sigue con el resultado para su guion, y el guion pone la marca del miembro, abre la puerta o, con Lance, sigue hacia el Salón de la Fama. Nada se escribe en la partida desde fuera.
- Al perder, lo lleva al Centro Pokémon su guion (`WhiteOut`). Nuestro salto al Centro queda solo para el compañero sin guion (`BOX.scripted`).
- Si el que decide se va antes de empezar, el combate retenido vuelve a como estaba y se pelea a solas. Si se va a mitad, el juego vuelve a su punto de retorno (ADR 0039), retenido ante el miembro, y de ahí a solas.

## Alternativas consideradas

- **Un mensaje por paquete:** pasaría del límite del servidor a 4×.
- **Mandar solo lo que elige cada uno y calcular el combate en los dos:** es el enfoque 2 del ADR 0038, descartado.
- **Numerar los mensajes:** lo que no se confirmara habría que repetirlo de golpe, mensaje a mensaje. Tras 15 s de corte serían más de cien seguidos, y el servidor echaría al jugador.
- **Que cada uno mande al otro y que cada juego ordene:** los dos juegos podrían ver los paquetes en otro orden.
- **Que el compañero se una desde el mapa, como hoy, y darle la victoria escribiendo la marca del miembro:** con Lance no hay marca, y el Salón de la Fama, el final y el guardado los hace su guion (#62). Además, el ADR 0053 no da victorias de la Liga a quien no ha peleado en la suya.
- **Un mensaje nuevo para decir «decide tú»:** con la regla común, `invite` y `answer` bastan. Un mensaje nuevo, una app anterior lo descartaría sin contestar, y el otro se quedaría esperando la respuesta.
- **Subir a `v: 2`:** una app anterior dejaría de hablar con la nueva también para los demás combates.
- **Preguntar «¿Te unes?» al compañero retenido:** los dos ya han elegido pelear contra ese miembro, y el que decide sigue teniendo «Pelear a solas». Lo decidió el propietario en #94.

## Consecuencias

- Medido con dos juegos y el servidor de salas local: 12 mensajes por segundo en el combate, y como mucho 16 tras un corte de 15 s, sumando todos los canales.
- Una app sin combates en pareja no recibe nada: no manda `ready`.
- Con una app anterior, la invitación con `seat` le llega como una normal. Si está retada, la rechaza y cada uno pelea el suyo. Si está libre, se une desde el mapa, sin que avance su Liga. Nadie se queda colgado.
- Un motor que ofrezca `seat` tiene que llevar al compañero retenido hasta el final de su propio combate, también si el otro se va: ninguno de los dos se queda sin su combate.
- `tools/duo-battle` lo comprueba con los casos `sala`, `sala-corte` y `sala-corte-15`, y los de la Liga con `liga`, `liga-perder`, `liga-solo`, `liga-corte` y `liga-veterano`.
