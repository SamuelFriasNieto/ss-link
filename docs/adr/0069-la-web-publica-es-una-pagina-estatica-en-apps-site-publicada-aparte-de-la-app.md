# 0069. La web pública es una página estática en apps/site, publicada aparte de la app

- Fecha: 2026-12-25

## Contexto

Para probar ss-link había que llegar al repositorio, buscar la última versión y dar con el instalador. El usuario quiere una web pública y bonita que enseñe lo que hace la app, deje la descarga a un clic y anime a colaborar (#333). Aprobó un prototipo en el navegador: dos ventanas de la app con el mismo instante de dos partidas, que bajan con quien lee.

- **Enseña justo lo que no puede estar en el repositorio:** clips, fotos e iconos del juego (ADR 0035).
- **La abre cualquiera, con el aparato que tenga.** Aunque falle el programa o no llegue un vídeo, hay que poder leerla y descargar.
- **La app se publica al unir su PR de versión**, tras pasar los tests de todo el repositorio (ADR 0017). Un cambio en la web no puede sacar una versión de la app. Y los tests de la web se pasan también ahí: no pueden depender de internet, de un navegador ni de los clips, porque pararían la publicación.

## Decisión

**`apps/site` (`@ss-link/site`) es HTML, CSS y TypeScript con esbuild, sin framework**, a partir del código del prototipo. Se llama `site` porque «web» es aquí la app en el navegador (ADR 0007).

**La página quieta va primero y el movimiento, encima.** `index.html` está entero sin programa: los textos, una foto de cada escena con su descripción y la descarga. El programa pone encima las dos ventanas que viajan, y si no arranca, si falla a medias, si el sistema pide menos movimiento o si la ventana es tan baja que los capítulos no caben (un móvil apaisado), queda la quieta. Los lectores de pantalla leen siempre la quieta.

**Una página por idioma, cada una con su dirección:** inglés en `/` y español en `/es/` (#480). Un enlace normal lleva de una a otra: funciona sin programa y no hay nada que recordar del visitante. Son dos HTML escritos enteros, y un test comprueba que tienen las mismas partes. Los clips son los mismos.

**Un clip por escena, con los dos juegos juntos.** Cada ventana pinta su mitad en un lienzo. Así van siempre en el mismo instante y el móvil solo reproduce un vídeo.

**Lo que sale del juego va en `apps/site/media/`, que git ignora.** En el repositorio está solo la lista (`media.json`). Sin esos archivos, la página se construye y pasa los tests, también en la integración continua.

**No importa nada de la app.** Los colores, los bocadillos y las tarjetas son copias: una app no puede importar otra (ADR 0003), y así un cambio en una no rompe la otra.

**No pide nada a otros sitios ni usa cookies.** Las letras van incluidas, con su licencia.

**Se publica en Vercel** (elección del usuario), en el plan gratuito. Lo hace el usuario con una orden que sube la página ya construida (#335), como con el servidor de salas (ADR 0014). Vercel no se conecta al repositorio: la construiría sin los clips.

**Va aparte de las versiones de la app** (ADR 0017). El botón baja siempre la última, así que no hay que publicar la web con cada una.

## Alternativas consideradas

- **React, como en la app, o un generador como Astro:** ayudan con muchas páginas o mucho estado. Aquí serían una dependencia más que tener al día.
- **Elegir el idioma por el del navegador:** pide programa o un servidor que redirija, y quien quiera el otro tendría que elegirlo en cada visita o dejar algo guardado.
- **Una plantilla con los textos aparte, como en la app (ADR 0075):** con dos idiomas ahorra poco, y la página dejaría de ser un HTML que se lee y se publica sin tocar. Con un tercero habría que volver a pensarlo.
- **Rehacer el prototipo desde cero:** costaba más y arriesgaba lo que había gustado.
- **Usar en la guía los paneles de la app:** un cambio en ellos podría romper la web, y la web, la publicación de la app.
- **Guardar los clips en el repositorio:** repartiría imágenes de Nintendo con el código, y se quedarían en su historial.
- **GitHub Pages:** valía, pero pide un repositorio aparte para los clips.
- **Cloudflare**, donde ya está el servidor de salas: no sirve los vídeos por trozos sin añadir código, y Safari lo pide. Además, es el más afectado por los bloqueos de las operadoras españolas los días de partido.

## Consecuencias

- Lo que cambie en la app y se vea en la web (los juegos comprobados, los temas, los paneles, el aviso de Windows) hay que pasarlo a mano.
- Git no guarda los clips. Hay que conservarlos aparte, y si cambia uno, ajustar los tiempos de lo que pasa encima.
- El plan gratuito de Vercel tiene un tope de 100 GB al mes, y al pasarlo puede pausar la web. Por eso la página entera no pasa de 5 MB y cada clip se pide al acercarse a su escena.
