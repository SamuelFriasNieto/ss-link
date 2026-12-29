# Estilo de los vídeos

Lo que hace que todos parezcan de la misma cuenta. El modelo es `src/videos/intro.tsx`: ante la duda, haz lo que hace ese vídeo.

## A quién se habla

A quien jugó a Pokémon en la DS y tiene un amigo con quien le gustaría repetirlo. Se le habla de tú a tú, en inglés sencillo, contando lo que va a vivir y no cómo está hecho. Quien puede colaborar es la misma persona con ganas de más: los vídeos para colaboradores mantienen el tono y cambian el cierre.

## Formato

- 1080×1920, 60 fotogramas por segundo, de 18 a 25 segundos.
- **Se entiende leyendo.** Sin voz. Sale sin sonido: la música la pone una persona al publicar.
- Texto en inglés, y el juego en inglés siempre que se lea algo suyo.
- Una sola idea por vídeo.

## Estructura

1. **Gancho** (0-3 s): el fotograma 0 ya tiene título y juego, porque es la portada. Frases de dos o tres palabras, o una pregunta.
2. **Demostración**: lo que se cuenta pasa en el juego en ese mismo momento. El instante clave cae con su palabra: la entrenadora ve a Leo en «challenges».
3. **Respiro**: tras la frase importante, de uno a tres segundos y medio sin subtítulo, para mirar el juego (`hold`, en `src/script.ts`).
4. **Cierre** (3 s): `EndCard`, igual en todos.

## Leo y Ana

- Leo, dorado y arriba. Ana, azul y abajo. Siempre: el color dice de quién es cada cosa, también en los textos.
- Quien mira es Ana. «Your friend» es Leo: a él lo retan y él gana la medalla; ella se une y la recibe.
- Las dos ventanas enseñan **el mismo instante** en las dos partidas, grabado a la vez.

## Textos

- **Título**, arriba: resume la escena en dos líneas cortas, con la palabra clave en Geist Pixel y en color. Una palabra clave por línea.
- **Subtítulo**, abajo: la frase entera, palabra a palabra. Cabe en una línea: unas 34 letras entre signos de puntuación.
- Frases cortas, en presente y con verbos: «Jump in», «See each other on the map».

## Imagen

- Fondo casi negro con las dos luces (`Backdrop`). Colores y letras, en `src/theme.ts`: son los de la web.
- El movimiento es suave y sin rebote (`ease`). **Las ventanas viajan** de una escena a otra, y lo que cambia dentro se funde. Un destello solo cuando los dos mundos se juntan: uno o dos por vídeo, tres como mucho.
- En el mapa se ven 160 filas del juego; si hay texto suyo que leer, las 192 (`rows`).
- Por encima de 190 px y por debajo de 1600 px solo hay fondo: ahí Instagram pone lo suyo.
- El logo es el icono de la app (`Logo`).

## Lo que se cuenta

- Tiene que ser cierto **en el juego que se ve**: `docs/playing.md` dice qué hace cada uno. Que tu Pokémon te siga, por ejemplo, es solo de HeartGold y SoulSilver.
- Lo que se ve ha pasado de verdad en la app. Se recorta y se acelera; no se finge.
- Proyecto de fans, no oficial. La ROM la pone cada uno, y nunca se dice de dónde sacarla.
- Nada personal en pantalla: nombres de verdad, rutas del equipo, códigos de sala.

## Al publicar

- Texto en inglés: una frase que enganche, qué hace, «Free for Windows, link in bio. Bring your own ROM.», que la app está en español por ahora y se puede ayudar a traducirla (mientras siga abierto el issue #354), y «Unofficial fan project, not affiliated with Nintendo, Game Freak or The Pokémon Company.»
- Cinco a siete etiquetas: `#pokemon`, las de los juegos que se ven, `#nintendods` o `#nintendo3ds`, `#retrogaming`, `#opensource`.
- La etiqueta de contenido hecho con IA hace falta si algo generado pudiera pasar por real (una voz, una persona). El juego grabado y los rótulos no lo son.
