# 0064. Capacidad WIDE_VIEW: más mundo a los lados de la pantalla principal

- Fecha: 2026-12-24

## Contexto

Queremos una vista ancha (16:9 y 16:10) que no estire la imagen: que el juego dibuje más mundo a los lados. Un emulador modificado podría dibujar el 3D más ancho y entregar los lados aparte del 2D. Aquí se busca sin modificar melonDS DS.

## Decisión

El núcleo define la capacidad opcional **`WIDE_VIEW`**, con un solo método: `apply(ratio)`. La app lo llama antes de cada fotograma emulado con la proporción elegida (null, ninguna) y recibe la que lleva la imagen de ese fotograma (null, la de siempre). Está en el núcleo, y no en una familia, porque quien la usa es la app, que no sabe de juegos.

- **La imagen del emulador mide lo mismo.** Sale apretada a lo ancho, y la ventana ensancha la pantalla principal. La proporción viaja con cada fotograma (`frame.wide`) para que la imagen y su tamaño cambien en el mismo refresco.
- **El hueco es siempre el ancho.** Cuando la imagen no la lleva (un combate, un menú), se enseña en su proporción, centrada, con negro a los lados.
- **En la 4.ª generación** se cambian dos datos, nunca código: la proporción de la cámara del mapa y la matriz de proyección que el juego ya tiene preparada (`NNS_G3dGlb.projMtx`). Hacen falta los dos: HG/SS y Platino solo preparan la matriz al entrar en el mapa. La matriz se encuentra por la huella de `Camera_ApplyPerspectiveType`. Si no aparece, no se toca nada y la imagen se queda en 4:3.
- **En la 5.ª generación** basta un dato, la proporción de la cámara del mapa: el juego vuelve a preparar la matriz con ella en cada fotograma. Se llega a la cámara por punteros desde los datos de la versión. Sus cámaras propias (el Puente Saeta, Ciudad Porcelana) son la misma, movida.
- **Se pone y se quita mirando cómo está la cámara**, sin recordar lo que se hizo: así vale también tras cargar un estado guardado con la opción puesta.
- Es un ajuste de cada jugador. Nada viaja por la sala ni acaba en la partida guardada.

## Alternativas consideradas

- **Estirar la imagen**: deforma los personajes y no enseña nada nuevo.
- **Cambiar la constante de 4:3 en el código del juego** (`writeCode`): se probó. Afecta a todas las escenas, y el combate, que es casi todo 2D, solo sale estirado.
- **Un melonDS modificado que entregue los lados aparte**: los textos saldrían en su tamaño, pero habría que mantener el cambio en el dibujado 3D del núcleo.
- **Volver a 4:3 con un diálogo abierto**: la imagen cambiaría de tamaño cada vez que se habla con alguien. El propietario prefirió los diálogos ensanchados.

## Consecuencias

- En el mapa, lo que el juego dibuja en 2D en la pantalla de arriba (los diálogos, el nombre del sitio) sale más ancho: un 33 % en 16:9 y un 20 % en 16:10.
- La pantalla de arriba tiene los mismos 256 píxeles de ancho para más mundo: a lo ancho, algo menos de detalle.
- Lo que se dibuja encima del juego (ADR 0048) cae en su sitio, porque `ON_SCREEN` proyecta con la proporción de la cámara. Su tamaño sale de la altura de la pantalla, no del ancho.
- En el Subsuelo de Sinnoh el mapa está en la pantalla táctil: ahí no se ensancha.
- Otro motor la ofrece si sabe ensanchar la cámara de su juego. Sin ella, la opción no hace nada y la pestaña Vídeo lo dice.
- **En la GBA no se ofrece**: sus juegos son 2D, así que no hay cámara que ensanchar, y la consola solo dibuja 240 puntos de ancho. Haría falta otra forma, con un mGBA modificado o dibujando la app los lados: está por investigar (#554).
- **En la 3DS no se ofrece, a propósito**: su pantalla de arriba ya es de 5:3 (400×240), más ancha que 16:10. En 16:9 solo se vería un 7 % más a los lados, y los textos saldrían deformados. La pestaña Vídeo dice que ya se ve en panorámica: lo sabe por la pantalla de la consola, no por el juego.
