# Colaborar en ss-link

Gracias por pasarte. No hace falta conocer el proyecto, ni siempre saber programar.

## Sin programar

- **Prueba tu juego** y [cuéntanos si va bien](https://github.com/SamuelFriasNieto/ss-link/issues/new?template=he-probado-mi-version.yml), también si va perfecto: solo hemos comprobado unas pocas versiones.
- **Cuenta un fallo o una idea** con [uno de los formularios](https://github.com/SamuelFriasNieto/ss-link/issues/new/choose).
- **Traduce la app.** El plan está en [#354](https://github.com/SamuelFriasNieto/ss-link/issues/354).

El repositorio es público. **No subas ni enlaces ROMs, partidas ni BIOS**, y no pidas dónde conseguirlas.

## Con código

1. Elige algo. Los issues con la etiqueta [`good first issue`](https://github.com/SamuelFriasNieto/ss-link/issues?q=is%3Aopen+label%3A%22good+first+issue%22) son pequeños y no piden conocer las tripas del juego. Comenta que lo coges, para que no lo hagan dos personas. Si es algo grande, acordadlo antes en el issue.
2. Haz un *fork* y prepara el proyecto como dice [Puesta en marcha](README.md#puesta-en-marcha). Hace falta Windows 11, Node 24 y pnpm 10. Para trabajar en la web, además, `pnpm --filter @ss-link/site run fetch-media` baja sus clips.
3. Una rama por cambio, con el test primero cuando haya lógica. Los nombres en el código van en inglés; los comentarios y los textos, en español.
4. Al hacer commit se pasan solas las comprobaciones de lo que has tocado. Para pasarlas todas: `pnpm lint && pnpm typecheck && pnpm test && pnpm build`.
5. Abre el PR con la plantilla. El título lleva la forma `tipo(ámbito): descripción`, por ejemplo `fix(sala): el código se copia sin espacios`, porque de ahí salen las notas de cada versión. Si el cambio se ve, añade una captura.

El PR lo mira una persona antes de unirlo. Si se queda parado, pregunta sin miedo.

## Para orientarte

- [Estructura](README.md#estructura): qué hay en cada carpeta.
- [Probar la app](docs/probar-la-app.md): sin hacer clic, o con dos jugadores en el mismo PC.
- [`CLAUDE.md`](CLAUDE.md): las reglas del proyecto. Está escrito para agentes de IA, pero vale para cualquiera: qué capa puede usar cuál y cómo se prueba. Cada paquete tiene el suyo, corto. Lo de las revisiones con agentes al publicar la rama solo se pide a quien usa Claude Code.
- [`docs/adr/`](docs/adr): por qué las cosas son como son.

Al colaborar aceptas que tu código se publique con la licencia del proyecto, GPLv3.
