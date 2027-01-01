# @ss-link/feature-friends-on-map

Funcionalidad "Amigos en el mapa" (capa `feature`: depende de `core` y `family-pokemon`). Los demás jugadores de la sala andan por tu juego como un personaje más, con su Pokémon detrás. Se mandan emotes, y se puede seguir a un amigo con una etiqueta y una flecha encima del juego.

- `src/logic` (`./logic`, corre en el motor): `friendsOnMapLogic`, con `requires: [OVERWORLD]` y `requiresPorts: [UI_BRIDGE, NETWORK]`.
  - **Se ve a todos los de la sala con quien se puede: no hay interruptor** (decidido en #56). Cuándo y cómo es seguro tocar el juego lo decide el motor, en `Overworld.show` (ADR 0028). Por eso llama a `show` en **cada** `frame`, también sin nadie: es lo que limpia los restos.
  - Por la sala viaja `{ v: 1, actor: WireActor | null }` (ADR 0029), con el Pokémon que te sigue en `actor.follower` (ADR 0049): una app anterior lo ignora y te sigue dibujando. En Blanco y Negro lleva también `exact`, si la casilla no lo dice todo; en X e Y, siempre, y `area`, los exteriores en los que está: Kalos tiene varios, con coordenadas que se repiten; y `outfit`, la ropa que lleva. En Esmeralda, `area` en los mapas que se tocan con otros, y `exact` si no está a la altura del suelo. Con Surf, `actor.pace` es `surf`: una app anterior lo toma por `null` mientras dure. Cuándo se sube la versión, en el ADR 0029. Cuando cambia, **15 veces por segundo como mucho** (el servidor admite 40 por jugador para todos los canales), y a quien entra. `null` es «no me dibujes». Lo que no se entiende cuenta como `null`.
  - **Los emotes van por su propio canal, `friends-on-map.emote`** (ADR 0048): `{ v: 1, emote }`, con una palabra de `EMOTES`. Por el del personaje, una app anterior los tomaría por «no me dibujes». Como mucho 4 por segundo; los demás solo los ves tú. Duran 2 s desde que llegan, y uno nuevo sustituye al anterior.
  - Fuera del mapa (un combate) no manda nada: para los demás sigues donde estabas.
  - Si la versión del juego no se reconoce, manda lo que sabe por `POSITION`: mapa, casilla y último paso, con aspecto de chico.
  - Solo con jugadores cuyo anuncio incluye `friends-on-map`, de la familia Pokémon y con el mismo `familyWire` (ADR 0013). A los demás de la sala solo se les nombra (con qué juego están).
  - A la interfaz le dice, en cada fotograma que cambia: quién hay y dónde está respecto a ti (`Whereabouts`), dónde sale cada uno en la pantalla (`ON_SCREEN`, si el motor lo ofrece; sin él, `spots` es null y no hay emotes ni flechas), los emotes que duran y el motivo si no se puede.
- `src/ui` (`./ui`, corre en la ventana):
  - `FollowButton`: «Seguir» a un amigo. La app lo pone al abrir a cada persona de la sala; solo está montado mientras se ve.
  - `FriendsOnMapOverlay`: un lienzo encima del juego (la app lo monta en `#game`, con dónde se ve cada pantalla, `PlacedScreen`). Está siempre, así que es quien deja de seguir a los que se van. `plan.ts` decide qué se dibuja (emotes, etiquetas y flechas) y `draw.ts` lo dibuja.
  - `follow.ts`: a quién sigues, compartido por los dos. Dura la sesión: no se guarda. Su orden da el color (`COLORS`).
- `src/texts/`: lo que lee el jugador, en cada idioma (ADR 0075).
- `src/messages.ts`: el contrato entre ambas partes. La interfaz manda `{ ready: true }` al montarse; la app manda `{ emote: n }` (1 a 8) al pulsar su tecla o empujar el stick derecho.
