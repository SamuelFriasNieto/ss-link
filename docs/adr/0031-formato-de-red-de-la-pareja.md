# 0031. Formato de red de la pareja

- Fecha: 2026-12-13
- Precisado por 0033: el `state` lleva también los entrenadores corrientes vencidos.
- Precisado por 0043: lo que hay guardado; lo que se recuerda de la pareja ya no solo crece.

## Contexto

Para la historia en pareja (ADR 0030) dos jugadores tienen que poder emparejarse para una partida, y cada uno tiene que saber qué jefes ha vencido el otro, aunque no coincidan en la sala.

- **El usuario quiere el botón en el panel de amigos.** Una funcionalidad no puede poner nada en el panel de otra (ADR 0003): la pareja va dentro de `friend-panel`.
- **El canal del panel ya lleva `FriendState`.** Una app anterior marca como «datos que no se entienden» cualquier mensaje de ese canal que no lo sea.
- **ss-link no tiene cuentas ni base de datos:** LinkCable guarda la pareja en su servidor, por partida en la nube.
- El servidor admite 40 mensajes por segundo y jugador, sumando todos los canales (ADR 0014).

## Decisión

**La familia gana `WireRun`,** que es `StoryRun` tal como viaja: la historia, el nombre y el ID del entrenador. Lo validan `parseWireRun` y `sameRun`. Las claves de jefe las valida `parseStoryKeys`: como mucho 100, de `[a-z0-9-]` y hasta 32 letras cada una, sin repetidas. `WIRE_PROTOCOL` sigue en 1: son tipos nuevos.

**La pareja va por su propio canal, `friend-panel.duo`.** Una funcionalidad puede usar canales con su id delante; el prefijo `app.` sigue siendo de la app (ADR 0019). Los mensajes llevan `v: 1` y se validan enteros o se descartan:

- `state`: mi partida (`WireRun` o `null`), mi pareja en ella (`WireRun` o `null`) y los jefes que he vencido. Se manda cuando cambia y a quien entra en la sala. No sale hasta saber si la partida tiene pareja, ni sin partida si antes no la había.
- `ask`, `cancel`, `answer` (`yes`, `taken`) y `end`: pedir, retirar la petición, contestar y deshacer. Una petición caduca al minuto o si quien la hizo se va. Quien ya tiene pareja contesta `taken`, y no le sale nada. Al emparejarse, la petición que hubiera abierta de otro se contesta `taken`.

**Viaja el estado, no los avisos.** La partida de cada uno da lo que le falte de lo que ha vencido el otro. Aguanta que el otro no esté, los estados de guardado y las partidas cargadas otra vez.

**Se comparte solo si cada uno tiene al otro como pareja de su partida.** Si su `state` no te nombra, la ha deshecho sin que estuvieras: la tuya se borra y se avisa. Para eso se espera 10 s tras emparejarse, porque su estado tarda en llegar.

**Se guarda en `STORAGE`, por cada partida:** `duo/<historia>-<ID>-<nombre en hexadecimal>.json`, con la pareja, su nombre en la sala y lo último que se sabe de lo que ha vencido (solo crece). Sin `STORAGE`, la pareja dura lo que la sesión.

## Alternativas consideradas

- **Mandar avisos («acabo de vencer a Morti»):** un aviso perdido no vuelve, y haría falta una lista de pendientes en un servidor.
- **El mismo canal del panel:** una app anterior dejaría de enseñar los datos del amigo hasta su siguiente `FriendState`.
- **Reconocer a la pareja por su nombre en la sala o su id de jugador:** cambian; el nombre y el ID del entrenador de la partida, no.
- **Guardar la pareja en el servidor de salas:** necesitaría cuentas y una base de datos.

## Consecuencias

- Con una app anterior no pasa nada: no manda `state` por este canal, así que junto a ella no sale el botón.
- El estado solo se manda cuando cambia y pesa poco: no cuenta en el límite de mensajes.
- La pareja vive en el PC: en otro PC no se recuerda.
- **Nadie se empareja sin pedirlo o aceptarlo.** Un «sí» solo empareja si contesta a una petición que no se ha cancelado, y como mucho 10 s después de que caduque. Cambiar de partida o emparejarse con otro retira la petición. Cualquier otro «sí» se contesta con `end`.
- Cualquiera puede decir que juega una partida con un nombre y un ID. Quien se hiciera pasar por la partida de tu pareja, con su nombre y su ID, podría darte sus jefes. Entre amigos basta.
- Un juego con otra historia lleva su propio valor de `story` (Platino, `pt`): dos partidas solo se emparejan si coincide.
