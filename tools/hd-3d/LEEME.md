# Gráficos 3D en HD: ¿puede dibujar el núcleo con OpenGL en el proceso del motor? (issue #373)

Investigación, parte 1 de #370. **Sí se puede, y compensa en el mapa.** Medido el 2026-12-25 con un Ryzen 5 3600 y una RTX 3060, HeartGold (Europa) y el núcleo `1.4.0-sslink.1` sin cambios.

## Qué se ve

- **Mapa**: los edificios, los tejados y los bordes salen mucho más definidos. Las texturas y los personajes conservan sus píxeles.
- **Combate**: en la escena probada (el menú de un combate de entrenador) no cambia nada: es todo 2D.
- **`compute` sale limpio; `opengl` (el clásico) deja costuras negras** entre las piezas del suelo. Hay que usar `compute`, que pide OpenGL 4.3.

## Cuánto cuesta (ms por fotograma, mediana de tres tandas de 300)

En el proceso del motor de Electron (`utilityProcess`), en Ciudad Trigal. «1 de 5» es dibujar uno de cada cinco, como a 5×. «Enviar» es copiar un fotograma y mandarlo a la ventana, y se suma por cada fotograma que se ve.

| Dibujado | Todos | 1 de 3 | 1 de 5 | Enviar (motor) | Hasta pintarse |
| --- | --- | --- | --- | --- | --- |
| Software (hoy) | 4,68 | 3,48 | 3,29 | 0,39 | 1,13 |
| compute 2× | 4,65 | 3,47 | 3,27 | 1,66 | 3,67 |
| compute 4× | 5,33 | 3,78 | 3,35 | 7,05 | 12,94 |
| compute 4×, lectura sin esperar | 4,00 | 3,20 | 3,05 | 6,79 | 12,93 |

- **Lo caro no es dibujar: es mandar la imagen a la ventana.** A 2× casi no se nota. A 4× son 6 MB por fotograma: a velocidad normal cabe en los 16,7 ms, y a 5× no. Cálculo, sin probarlo en la app: a 60 imágenes por segundo, el tope pasaría de unas 4,9× (hoy) a unas 4,6× (2×) y unas 2,9× (4×).
- La lectura sin esperar entrega la imagen del fotograma anterior.
- `compute` compila sus shaders al arrancar: unos 2 s más.

## Lo demás

- **Estados de guardado**: miden lo mismo y se cargan entre software y `compute` en los dos sentidos.
- **Panorámica**: funciona igual, a 1024×1536.
- **Fotogramas que no se ven**: nuestro parche solo ahorra el 2D por software. Con OpenGL el núcleo sigue dibujando casi todo, y aun así no va más lento.

## Cómo se hace, y lo que hace caer el proceso

`gl.ts` crea una ventana que nunca se enseña, un contexto de OpenGL 4.3 con ella, y lee la imagen con `glReadPixels`.

- **Nada de llamadas nativas dentro de una llamada del núcleo a JavaScript.** Con `glReadPixels` dentro del aviso de vídeo, V8 aborta a ratos (`IsOnCentralStack`). El contexto se crea antes de cargar el juego, y la imagen se lee cuando `retro_run` ya ha vuelto.
- **`get_proc_address` no puede ser una función de JavaScript**: el núcleo pide unas 1000 funciones en una sola llamada y el proceso se cae al volver. Son unas líneas de código máquina.
- Con las dos cosas, ninguna caída en los más de 20 arranques siguientes. Antes caía la mitad.

## Sin comprobar

- Otras tarjetas (AMD, Intel, integradas) y un PC sin OpenGL 4.3. `HiddenGl` lanza un error si no puede crear el contexto: ahí se volvería al software.
- Una partida larga, dos copias a la vez (`coop`), y los personajes de los amigos y los emotes sobre la imagen grande.
- Los juegos de la 5.ª generación, que usan más 3D en los combates.

## Recomendación

Seguir con #374 y #375, con `compute`, ofreciendo 2× y quizá 3×. El 4× pide antes abaratar el envío (por ejemplo, mandar en grande solo la pantalla con 3D).

## Repetirlo

`run.ts` mide y captura en Node, `electron.ts` lo mismo en el proceso del motor, y `scenes.ts` guarda estados en un sitio del mapa o en un combate. El uso está al principio de cada archivo.
