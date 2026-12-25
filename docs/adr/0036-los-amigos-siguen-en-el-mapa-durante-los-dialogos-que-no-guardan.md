# 0036. Los amigos siguen en el mapa durante los diálogos que no guardan

- Fecha: 2026-12-13
- En Blanco y Negro no hace falta: allí los amigos siguen también al guardar (ADR 0028).

## Contexto

El ADR 0028 quita a los amigos con cualquier tarea del mapa en marcha, porque el juego guarda en la partida a todos los personajes que haya. Un diálogo, un cartel o un entrenador que te reta también son tareas, así que al hablar con alguien el compañero desaparecía. El usuario quiere que siga ahí.

No se puede quitar la regla sin más: guardar también puede ser un guion. Lo que dice el código del juego (pret/pokeheartgold), comprobado con los 965 archivos de guiones de SoulSilver España:

- Los personajes se copian a la partida en una sola función. Llegan a ella el menú START, que no es un guion, y dos órdenes de guion: `SaveGameNormal` y `ScrCmd_579`.
- Esas órdenes están en el archivo de guiones comunes, donde solo las usan el 2005 y el 2006, y en los de unos pocos mapas (el Frente Batalla, la Terminal Global…).

## Decisión

**Mientras la tarea en marcha sea un guion que seguro que no guarda, los amigos siguen en el mapa.** Aparecen, andan y se van como siempre. Con todo lo demás (menús, puertas, combates) se quitan, como dice el ADR 0028.

- `overworld/script.ts` reconoce el guion por la marca que le pone el juego y mira **el archivo entero** de cada guion en marcha, no por dónde va. Así se sabe desde el primer fotograma.
- **Puede guardar** si es el 2005 o el 2006, si su archivo llama a uno de ellos o, en los guiones de un mapa, si su archivo tiene una de las dos órdenes.
- **Ante la duda, se quitan:** un guion empezado por otra tarea, un archivo que no se encuentra o un juego con otra cantidad de órdenes.
- Al hablar, el juego deja quietos a todos los personajes. A los nuestros se les quita esa marca: los mueve otro jugador.

La historia compartida (ADR 0030) no cambia: sigue esperando a que no haya ninguna tarea.

## Alternativas consideradas

- **Quitar a los amigos solo al llegar a la orden de guardar:** con siete amigos y a 5× hacen falta unos 40 fotogramas para quitarlos, y la orden se ejecuta en uno.
- **Borrarlos de la copia antes de que se escriba:** el juego copia y empieza a guardar en la misma llamada.
- **Una lista de mapas donde se guarda:** hay que mantenerla a mano, y no se entera si un guion es distinto en otra versión.
- **Dejar al amigo quieto mientras hablas:** más simple, pero al acabar daría un salto hasta su sitio.

## Consecuencias

- Comprobado con SoulSilver España: el amigo sigue y anda durante un diálogo. Hablando con alguien que guarda, con siete amigos, a 5× y sin soltar la A, se van en 40 fotogramas, la partida empieza a escribirse a los 352 y sale limpia. Sin esta comprobación, quedan los siete dentro.
- `tools/overworld` lo repite con `--dialogo <plan.json>`. Hay que pasarla al tocar `script.ts`.
- En los mapas donde se puede guardar hablando, los amigos siguen desapareciendo en todos los diálogos del mapa. También en los de algún otro cuyo archivo tiene por casualidad los mismos bytes.
- Si un diálogo abre otra cosa (un combate, ponerle nombre a un Pokémon, cambiar de mapa), se van mientras dura.
- Los números de las órdenes son los de SoulSilver España y los de pret. Falta comprobarlos con HeartGold y otros idiomas.
- Platino tiene otras órdenes, otros guiones comunes y dos guiones a la vez en lugar de tres: son datos de cada programa (`game.json`). Comprobado con España y Europa (inglés): se van en 36 fotogramas y la partida empieza a escribirse a los 296.
- Diamante guarda con las mismas órdenes y los mismos dos guiones comunes que Platino, y son los únicos caminos de sus guiones a la función que copia los personajes. Comprobado con España: 36 a 40 fotogramas y 272.
- **El Salón de la Fama** (mapa 306) también guarda, con `HOFCredits` (`0xA3`, en `Task_GameClear`), que no copia los personajes y no está en la lista: no hace falta (#96).
  - Hoy los amigos no se ven en el Salón por casualidad: su archivo de guiones (el 825) tiene en mitad de sus datos los bytes de `ScrCmd_579`, igual en SoulSilver España y Europa.
  - Sin esa casualidad se ven, y la partida que queda guardada sale limpia igualmente: tras los créditos, «Continuar» lleva a la habitación del jugador (`Location_SetToPlayerRoom`), que se carga desde los datos del mapa.
  - Lo comprueba `pnpm --filter @ss-link/tools duo-battle -- <rom> <copia.sav> --casos sala-liga-campeon`, que abre en otro proceso la partida que deja el Salón.
