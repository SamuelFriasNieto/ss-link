# @ss-link/feature-friends-on-map

Funcionalidad "Amigos en el mapa" (capa `feature`: depende de `core` y `family-pokemon`). Los demás jugadores de la sala andan por tu juego como un personaje más.

- `src/logic` (`./logic`, corre en el motor): `friendsOnMapLogic`, con `requires: [OVERWORLD]` y `requiresPorts: [UI_BRIDGE, NETWORK]`.
  - **Decide a quién se ve** (sala, interruptor). Cuándo y cómo es seguro tocar el juego lo decide el motor, en `Overworld.show` (ADR 0028). Por eso llama a `show` en **cada** `frame`, también sin nadie o apagada: es lo que limpia los restos.
  - Por la sala viaja `{ v: 1, actor: WireActor | null }` (ADR 0029): cuando cambia, **15 veces por segundo como mucho** (el servidor admite 40 por jugador para todos los canales), y a quien entra. `null` es «no me dibujes». Lo que no se entiende cuenta como `null`.
  - Fuera del mapa (un combate) no manda nada: para los demás sigues donde estabas.
  - Si la versión del juego no se reconoce, manda lo que sabe por `POSITION`: mapa, casilla y último paso, con aspecto de chico.
  - Solo con jugadores cuyo anuncio incluye `friends-on-map`, de la familia Pokémon y con el mismo `familyWire` (ADR 0013).
- `src/ui` (`./ui`, corre en la ventana): `FriendsOnMap`, el interruptor (en `localStorage`, `friends-on-map.enabled`, encendido de fábrica) y a quién se ve. Sin título propio: la app lo pone dentro de la sección de la sala. Tras usarlo con el ratón suelta el foco: con el foco en la casilla, el teclado no llega al juego.
- `src/messages.ts`: el contrato entre ambas partes. La interfaz manda `{ enabled }` al montarse y en cada cambio; hasta entonces no se enseña a nadie.
