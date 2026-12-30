# 0070. Resolución: la imagen del emulador puede ser un múltiplo de la de la consola

- Fecha: 2026-12-25

## Contexto

melonDS DS sabe dibujar los gráficos 3D a varias veces la resolución de la DS, pero solo con OpenGL, y la app siempre ha dibujado por software. La investigación (#373) comprobó que se puede en el proceso del motor, que no tiene ventana, y que compensa en el mapa. Hasta ahora todo daba por hecho que la imagen mide lo que declaran las pantallas de la consola.

## Decisión

**`VideoFrame` puede medir un múltiplo entero de lo que declara la consola.** `SystemPlugin.screens` sigue en píxeles de la consola, y quien pinta saca la escala del ancho de la imagen. El táctil, la panorámica (ADR 0064) y lo que se dibuja encima (ADR 0048) siguen en coordenadas de la consola y no se enteran.

- **La resolución se fija al arrancar el proceso del motor**: es un dato de `LibretroEmulator`, no un método del puerto `Emulator`. La ventana la manda al abrir el juego. De fábrica es 1×, por software, sin tocar OpenGL.
- **Se usa el modo `compute` de melonDS**, con OpenGL 4.3 en una ventana oculta (`hidden-gl.ts`). En macOS, que se quedó en la 4.1, el modo `opengl` con unos parches (ADR 0081).
- **Si el equipo no puede, se dibuja por software** y Ajustes › Vídeo lo dice (`session.resolution`: la pedida y la que hay).
- **Se ofrecen 1×, 2× y 3×.** Lo caro es mandar la imagen a la ventana: a 4× son 6 MB por fotograma, y el juego acelerado pierde demasiado.
- **La partida se escribe nada más cargar el juego, antes de tocar la RAM.** Con OpenGL, el núcleo arranca la consola en su primer fotograma: borra la RAM y da la partida al cartucho. El adaptador da ese fotograma, sin imagen ni sonido, la primera vez que alguien lee o escribe la RAM. Si lo diera antes, el juego arrancaría con una partida nueva.

## Alternativas consideradas

- **Un campo `scale` en cada imagen**: repite lo que ya dice su ancho, y los dos podrían no coincidir.
- **Declarar las pantallas ya ampliadas**: obligaría a convertir coordenadas en el táctil y en todo lo que se dibuja encima.
- **El modo `opengl` clásico**, que pide menos: deja costuras negras en el suelo. Los parches de macOS las quitan, pero en Windows `compute` ya va bien y no hay que tocar el núcleo.
- **Cambiarla con el juego en marcha**: habría que reiniciar el motor, con la partida y la sala en medio.
- **Un módulo nativo propio** para OpenGL: habría que compilarlo y publicarlo por unas líneas. Bastan koffi y dos funciones en código máquina.

## Consecuencias

- Solo mejora el 3D. Los textos, los menús y los personajes conservan sus píxeles.
- Cada imagen pesa cuatro o nueve veces más. Si el PC no llega acelerado, la velocidad baja sola (ADR 0027). Con un Ryzen 5 3600 y una RTX 3060, en el mapa de Platino y pidiendo 5×: 4,5× por software, 5× al doble de resolución y 3,5× al triple.
- `compute` reparte la pantalla en baldosas con un tope de trabajo: con más de unas 16 capas a pantalla completa, deja trozos sin pintar. Lo hace una ROM de prueba, no se ha visto en los juegos.
- Los estados de guardado valen entre los dos dibujados.
- En Windows, comprobado con una tarjeta NVIDIA; falta con AMD, Intel e integradas. En macOS, con Apple Silicon (ADR 0081).
