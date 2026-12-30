# Publicar una versión

**Se publica al unir el PR de versión** (ADR 0017). Cada vez que se une algo a `main`, [release-please](https://github.com/googleapis/release-please) pone al día un PR abierto con el número que toca y el `CHANGELOG.md`. Cuando lo unes, crea la etiqueta y la versión en borrador. Después, GitHub Actions (*Publicar*) pasa las comprobaciones, construye el instalador, ensaya la instalación y la actualización, lo sube al borrador y lo publica en [Releases](https://github.com/SamuelFriasNieto/ss-link/releases). Las apps instaladas la descargan solas en la siguiente hora. Si algo falla, el borrador no le llega a nadie. Si fue un fallo pasajero, relanza los trabajos fallidos desde *Actions*. Si falla el código, borra solo el borrador (nunca la etiqueta), une el arreglo y publica el siguiente PR de versión (ADR 0017).

- **El número sale de los títulos de los PR** (se unen con squash), que van en inglés porque son las notas: `feat: …` sube el segundo número (0.3.63 → 0.4.0) y `fix: …` el tercero (→ 0.3.64). Los demás tipos (`docs`, `test`, `refactor`, `chore`…) no generan versión ni salen en las notas.
- **No cuentan** los commits que solo tocan `docs/`, las herramientas de `tools/` o el servidor de salas. Lo que no llega a quien juega, aunque toque la app, lleva otro tipo que `feat` o `fix`.
- **Si cambia el protocolo de sala,** publica el servidor antes de unir el PR (`apps/rooms-server/CLAUDE.md`). Si no, la publicación se para.
- **Si una versión sale mal,** une el arreglo: saldrá otra más alta. Las apps nunca vuelven a una anterior.
- **No borres** los archivos de la última versión (`RELEASES` y `*.nupkg`): son los que bajan las apps instaladas.

Para probar el instalador sin publicar nada y sin tocar tu app ni tus partidas:

```bash
pnpm --filter @ss-link/desktop run installer --test   # ss-link-prueba, en apps/desktop/installer/
pnpm --filter @ss-link/desktop run installer --test --version=0.3.1 --previous=apps/desktop/installer/prueba-0.3.0   # y una actualización
```

La app de prueba busca las actualizaciones en `http://127.0.0.1:8799`: sirve ahí la carpeta de la versión nueva.

## macOS

No se publica (ADR 0081): quien tiene un Mac crea el suyo. En un Mac, y solo allí:

```bash
pnpm --filter @ss-link/desktop run installer:macos          # ss-link-macos-arm64.dmg, en apps/desktop/installer/<versión>/
pnpm --filter @ss-link/desktop run installer:macos --test   # ss-link-prueba, con sus propias partidas
```

Hace las mismas comprobaciones que el de Windows antes de dar por bueno el paquete: que no lleve ROMs ni partidas, que cargue los tres núcleos y que abra su ventana. La versión sale de `apps/desktop/package.json`; `--version=0.3.1` pone otra.
