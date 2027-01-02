# 0033. Los entrenadores corrientes también se comparten

- Fecha: 2026-12-13

## Contexto

Probando con un amigo, el usuario vio que la pareja solo compartía los jefes (ADR 0030 y 0053): **un entrenador que vencía uno seguía retando al otro.** Pidió que se compartieran también los entrenadores corrientes, los que están por las rutas y los gimnasios.

- El juego guarda una marca por entrenador vencido: la bandera 1360 + su número. Solo la mira para no retarte otra vez y, en unos pocos sitios, para decidir otra cosa.
- El diseño lo había dejado fuera para que el otro no se quedara sin la experiencia de esos combates. El usuario prefiere que cuenten.

## Decisión

**`Story` gana `trainers()` y un segundo argumento en `catchUp`:** los entrenadores corrientes vencidos, por su número, con las mismas reglas que los jefes. Nunca se quita una marca, y solo se escribe con el mapa libre. No se cuentan uno a uno: no salen en lo que devuelve `catchUp`, ni el panel dice nada.

**Cuáles son corrientes es dato del juego** (`games/<programa>/trainers.ts`, sacado de pret: 394 números en HG/SS, 401 en Platino, 403 en Diamante y 467 en Esmeralda):

- Los personajes de los mapas que retan al verte (`std_trainer`).
- Los que tienen guion propio pero el juego marca igual: las cuatro disfrazadas del gimnasio de Ciudad Fucsia, una Bella del Centro Pokémon de Ciudad Olivo y una recluta de la Torre Radio.

**Quedan fuera:**

- **Los dos reclutas de la guarida Rocket que saben la contraseña (222 y 404).** Con los dos vencidos, al entrar el juego da por hecho que ya la tienes y se salta la escena de Lance.
- **Los equipos de revancha por teléfono**, que tienen su propio número: su marca dice cuál te toca la próxima vez.
- **En Esmeralda, los de la caseta de la playa (65, 493 y 647):** el premio se apunta al vencer al último, y con las marcas puestas se perdería. Tampoco los Winstrate ni Gabi y Ty, a los que el juego quita la marca o cuenta de otra manera.
- **Los combates de historia que el juego no marca** (el Anciano Li de la Torre Bellsprout, los científicos del gimnasio de Blaine…): se rigen por otras marcas, y darlos sería dar su escena.
- Un número que no esté en la lista no toca nada, venga de donde venga.

**Por la sala viajan en el `state` de la pareja (`trainers`), y se guardan con ella.** Lo valida `parseTrainerNumbers` de la familia: como mucho 1023 números, de 1 a 1023; los repetidos se quitan (así una lista que se junta de varios mensajes no puede pasarse). `DUO_VERSION` sigue en 1: una app anterior no manda el campo y cuenta como ninguno, y una pareja guardada por una versión anterior sigue valiendo.

## Alternativas consideradas

- **Compartir solo los de los gimnasios,** que ya se daban con su líder: los de las rutas seguirían retando, que es lo que vio el usuario.
- **Dar la experiencia y el dinero del combate:** no lo hace el juego al marcar a un entrenador, y no hay un combate de verdad del que sacarlos.
- **Mandar los avisos uno a uno:** como con los jefes, viaja el estado y no los avisos (ADR 0031).

## Consecuencias

- Quien va por detrás se encuentra las rutas ya despejadas por su pareja, y gana menos experiencia: es lo que pidió el usuario.
- El estado de la pareja crece con cada entrenador vencido, hasta unos 2,5 KB con todos: muy por debajo de los 16 KB de un mensaje de la sala.
- Las disfrazadas de Ciudad Fucsia recibidas de la pareja siguen con el aspecto de Sachiko hasta que vences a Sachiko o a una de ellas: el juego solo las descubre al combatir. Dicen su frase de después del combate y no atascan nada.
- Las parejas hechas con una versión anterior empiezan a compartir entrenadores sin haber visto la frase nueva del diálogo: conviene decirlo al publicar.
- Comprobado en el juego con dos sabios de la Torre Bellsprout: sin darlos te retan; dados, no.
- Un entrenador nuevo en la lista pide mirar con `rastro` y los guiones que nadie decida nada por su marca, salvo no retarte.
