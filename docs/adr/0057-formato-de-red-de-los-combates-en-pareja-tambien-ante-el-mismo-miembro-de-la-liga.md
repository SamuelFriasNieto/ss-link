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
- Si la pareja va por la Liga pero aún no ha llegado a ese miembro, el primero la espera sin límite, y ella lo ve sin dejar de jugar y puede unirse desde donde esté (#50, #95). Si está fuera o ya lo ha pasado, la invitación de siempre, de un minuto.
- Las dos invitaciones pueden cruzarse por la red.
- Una app anterior no sabe nada de esto, y no puede quedarse colgada.

## Decisión

**Un canal propio, `friend-panel.battle`,** como la pareja (ADR 0031): una app anterior no lo tiene y no ve nada. Solo se habla con la pareja mutua que está en la sala. Mensajes con `v: 1`, validados enteros o descartados:

- `ready`: si puedo unirme a tus combates, en cuál estoy y, si no puedo por algo que dura, por qué (`why`, hasta 80 caracteres sin ocultos; el panel lo enseña). Se manda cuando cambia y al aparecer la pareja. Si llega el primero de alguien, se le contesta con el propio: el suyo pudo llegar antes de que su juego se conociera, y entonces se descartó.
  - `ahead` (hasta 6 claves como las de `seat`): los contrarios compartidos que mi partida aún tiene por delante sin salir de donde está, en HG/SS, Platino, Diamante, Blanco, Negro, X, Y, Rubí Omega, Zafiro Alfa y Esmeralda los miembros de la Liga que me quedan en este intento. No va si está vacío.
- `invite`: me ha retado un entrenador (uno o dos, con sus nombres de hasta 16 letras), con un número de combate de hasta 16 letras y cifras y, si se sabe, el escenario de mi combate (`scene`, de 0 a 0xFFFF).
  - Con `seat` (hasta 16 de `[a-z0-9-]`), el contrario reta a cada uno en su propio juego, como un miembro de la Liga. En HG/SS es `league-will`, `league-koga`, `league-bruno`, `league-karen` o `league-lance`; en Platino y Diamante, `league-aaron`, `league-bertha`, `league-flint`, `league-lucian` o `league-cynthia`; en Blanco y Negro, `league-shauntal`, `league-grimsley`, `league-marshal`, `league-caitlin`, `league-n`, `league-ghetsis` o `league-alder`; en X e Y, `league-malva`, `league-siebold`, `league-wikstrom`, `league-drasna` o `league-diantha`; en Rubí Omega y Zafiro Alfa, `league-sidney`, `league-phoebe`, `league-glacia`, `league-drake` o `league-steven`; en Esmeralda, `league-sidney`, `league-phoebe`, `league-glacia`, `league-drake` o `league-wallace`.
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

**Esperar a la pareja que viene por la Liga** (#95). `DUO_BATTLE` gana `ahead?()`: los `seat` que la partida aún tiene por delante. Solo lo tiene un motor con `fightBeside`, y cada lado lo cuenta en `ready.ahead`.

- Si el `seat` del que está retado está en el `ahead` de la pareja, la invita aunque ahora esté en otro combate, y su plazo no corre mientras siga ahí. Si deja de estar (ha salido de la Liga), le queda el minuto entero desde ese momento. Si la pareja pierde ante otro miembro, vuelve al Centro de la entrada, donde el juego borra sus marcas: le vuelven a quedar todos, y la espera sigue.
- La pareja que recibe una invitación con un `seat` de su propio `ahead` no ve el diálogo «¿Te unes?»: con él abierto, sus teclas no llegarían al juego. La guarda aparte de sus combates y la enseña en el panel, «Ana te espera ante Mento», con «Unirme desde aquí». Sus propios combates (los miembros de antes) los pelea a solas, y al llegar al mismo miembro entra a su lado, como arriba.
- «Unirme desde aquí» la une desde el mapa: experiencia y premio, pero su Liga no avanza (ADR 0053). «Unirme siempre» no cuenta para estas invitaciones: unirse sola desde dentro de la Liga le haría perder su intento si pierden.
- Si el `seat` sale de su `ahead` en dos lecturas seguidas (una sola puede ser la partida leída a medias), el aviso pasa a ser la invitación de siempre, o un `answer` con `no` si ahora no puede. Si el retado deja de esperar (`over`, o su `ready.battle` ya no es ese combate, por si el `over` se perdió en un corte) o vuelve con otro id, el aviso desaparece.

**En HG/SS, Platino y Diamante** (`engines/pokemon-gen4`), el miembro sale del número de entrenador del combate retenido (`duo-battle/league.ts`, con los datos de `games/<juego>/league.ts`, de pret: el normal y el de revancha). `cleared` es `FLAG_GAME_CLEAR`. `ahead` sale del mapa (300 a 305, la entrada y las salas) y de las marcas de los vencidos en este intento (`FLAG_DEFEATED_*`, 0xE4 a 0xE7, que el guion de la entrada borra al volver a entrar), más Lance, que no tiene marca. En Platino, los mapas 175 a 185 (la entrada, las salas y sus ascensores) y las marcas 176 a 179. A Cintia su guion sí le pone una, la 180, pero nadie la borra: no se usa, porque tras la primera Liga nunca más estaría por delante. Diamante usa los mismos mapas y marcas, y no tiene revancha.

**En Blanco y Negro** (`engines/pokemon-gen5`, #351) el Alto Mando se reta en cualquier orden, así que no hay «siguiente»: `ahead` son todos los que quedan, y basta con que esté el que espera. La primera Liga acaba con N y Ghechis, y las siguientes, con Mirto; si uno va por la primera y el otro no, el final de cada uno es distinto y lo pelea a solas. N es el mismo `seat` en los dos juegos aunque sea otro entrenador (586 y 587). La marca de cada miembro del Alto Mando (2409 a 2412) se pone al hablarle, antes del combate: mientras el jugador siga ocupado en su sala, cuenta como por delante. `cleared` es la 2400. Una app anterior no admite seis claves en `ahead`, pero tampoco tiene combates en pareja en estos juegos.

**En X e Y** (`engines/pokemon-gen6`, #454) el Alto Mando también se reta en cualquier orden, y después espera Dianta. No hay equipos de revancha. `ahead` sale del mapa de la zona cargada (245 a 256), que también se sabe en un combate, y de las marcas de los vencidos (375 a 378), que el guion de cada uno pone después de ganar y el de la entrada borra; más Dianta, que no tiene. `cleared` es la 2640, y la pone el Salón de la Fama. La primera vez, AZ reta en el desfile de después: la escena lanza ese combate sin pasar por el evento que se retiene, y cada uno lo pelea a solas.

**En Rubí Omega y Zafiro Alfa** (también `engines/pokemon-gen6`, #631) se va en orden hasta Máximo. Hay dos vueltas, con otros entrenadores: la segunda la abre la historia de después de la Liga, que cada protagonista lleva en su variable (16498 el chico, 16500 la chica), cuando llega a 6. El `seat` es el mismo en las dos, así que una partida de cada vuelta luchan juntas, y decide la que aún no ha ganado. `ahead` sale del mapa (354 a 364) y de la marca de vencido de cada entrenador de la vuelta en curso, que pone su guion y que borran los siguientes si se pierde. Entre las dos vueltas no queda nadie: Máximo solo vuelve a luchar en la segunda. `cleared` es la 2720. El combate contra la rival o el rival, en los créditos, lo pelea cada uno a solas, como el de AZ.

**En Esmeralda** (`engines/pokemon-gen3`, #491) van en orden, y después espera Plubio. No hay equipos de revancha. `ahead` sale del mapa (0x1000 a 0x1009, las salas y los pasillos) y de las marcas de los vencidos (0x4FB a 0x4FE), que el guion de cada uno pone al ganar y el juego borra al salir; más Plubio, que no tiene. `cleared` es la 0x864. El compañero retenido no convierte su combate en otro: su juego, que ya lo tenía preparado, pasa a repetir el del que decide, y su guion sigue después como si lo hubiera ganado.

En los cuatro motores:

- El compañero retenido (`Duel`, `asBeside`) lleva su propio combate como el retado, pero en el lado 1. El juego sigue con el resultado para su guion, y el guion pone la marca del miembro, abre la puerta o, con Lance, sigue hacia el Salón de la Fama. Nada se escribe en la partida desde fuera.
- Al perder, lo lleva al Centro Pokémon su guion. Que lo llevemos nosotros queda solo para el compañero sin guion.
- Si el que decide se va antes de empezar, el combate retenido vuelve a como estaba y se pelea a solas. Si se va a mitad, el juego vuelve a su punto de retorno (ADR 0039), retenido ante el miembro, y de ahí a solas.

## Alternativas consideradas

- **Un mensaje por paquete:** pasaría del límite del servidor a 4×.
- **Mandar solo lo que elige cada uno y calcular el combate en los dos:** es el enfoque 2 del ADR 0038, descartado.
- **Numerar los mensajes:** lo que no se confirmara habría que repetirlo de golpe, mensaje a mensaje. Tras 15 s de corte serían más de cien seguidos, y el servidor echaría al jugador.
- **Que cada uno mande al otro y que cada juego ordene:** los dos juegos podrían ver los paquetes en otro orden.
- **Que el compañero se una desde el mapa, como hoy, y darle la victoria escribiendo la marca del miembro:** con Lance no hay marca, y el Salón de la Fama, el final y el guardado los hace su guion (#62). Además, el ADR 0053 no da victorias de la Liga a quien no ha peleado en la suya.
- **Un mensaje nuevo para decir «decide tú»:** con la regla común, `invite` y `answer` bastan. Un mensaje nuevo, una app anterior lo descartaría sin contestar, y el otro se quedaría esperando la respuesta.
- **Subir a `v: 2`:** una app anterior dejaría de hablar con la nueva también para los demás combates.
- **Saber si la pareja va por la Liga por su posición (`FriendState`):** la funcionalidad no conoce los mapas de ningún juego, y las marcas de los vencidos no viajan. Lo sabe su motor, y lo cuenta su `ready`.
- **Un mensaje nuevo, «voy de camino», en respuesta a cada invitación:** es un aviso, no un estado. Tras un corte o si sale de la Liga habría que repetirlo o retirarlo. `ready.ahead` lo saben los dos en todo momento.
- **Que la pareja vea la espera como el diálogo de siempre:** le pararía las teclas, y no podría llegar hasta el miembro.
- **Preguntar «¿Te unes?» al compañero retenido:** los dos ya han elegido pelear contra ese miembro, y el que decide sigue teniendo «Pelear a solas». Lo decidió el propietario en #94.

## Consecuencias

- Medido con dos juegos y el servidor de salas local: 12 mensajes por segundo en el combate, y como mucho 16 tras un corte de 15 s, sumando todos los canales.
- Una app sin combates en pareja no recibe nada: no manda `ready`.
- Con una app anterior, la invitación con `seat` le llega como una normal. Si está retada, la rechaza y cada uno pelea el suyo. Si está libre, se une desde el mapa, sin que avance su Liga. Nadie se queda colgado.
- Una app anterior no manda `ahead`: para la nueva, está fuera de la Liga, y se la espera su minuto. Si es la anterior la que espera, no lo ve, y espera su minuto. Esperar sin límite solo pasa entre dos apps nuevas.
- Un motor que ofrezca `seat` tiene que llevar al compañero retenido hasta el final de su propio combate, también si el otro se va: ninguno de los dos se queda sin su combate.
- `tools/duo-battle` lo comprueba con los casos `sala`, `sala-corte` y `sala-corte-15`, y los de la Liga con `liga`, `liga-perder`, `liga-solo`, `liga-corte` y `liga-veterano`, más la espera y unirse desde fuera con `sala-liga-espera`, `sala-liga-desde-aqui`, `sala-liga-fuera` y `sala-liga-fuera-perder`.
