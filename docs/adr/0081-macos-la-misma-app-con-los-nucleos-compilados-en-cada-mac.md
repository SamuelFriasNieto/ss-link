# 0081. macOS: la misma app, con los núcleos compilados en cada Mac

- Fecha: 2026-12-30

## Contexto

ss-link solo funcionaba en Windows. La mayor parte del código, que es TypeScript sobre Electron, vale igual en un Mac. Lo que no vale está en tres sitios: los núcleos, que son DLL que compilamos y publicamos nosotros (ADR 0032, 0073 y 0080); lo que el adaptador hace con funciones de Windows, y el instalador, que es Squirrel.Windows (ADR 0016).

macOS pone además límites propios:

- **OpenGL se quedó en la 4.1**, y el modo `compute` de melonDS (ADR 0070) pide la 4.3.
- **No trae Vulkan**, con el que dibuja el núcleo de 3DS (ADR 0073).
- **Todo el proceso comparte la biblioteca de C.** Cambiarle la zona horaria, como a `msvcrt.dll` (ADR 0026), movería también la hora de la app.
- **En Apple Silicon, el permiso para escribir código traducido es de todo el hilo.** El JIT del núcleo lo comparte con el de JavaScript.

Y la integración continua corre en Windows: lo que se haga para macOS no puede cambiar lo que ya está publicado allí.

## Decisión

- **Cada Mac compila sus núcleos**, con `pnpm fetch-core`: el mismo código fijado que en Windows (`source.env`) y los mismos parches. Junto a cada uno queda una ficha con la huella de su receta, y cuando cambia un parche o el script se vuelve a compilar solo. Manda la receta, así que un Mac lleva un núcleo nuevo en cuanto está en `main`; Windows, cuando se publica y se cambia `pinned-core.mjs`.
- **Todo lo que es solo de aquí va en `tools/core/macos`**, también los parches. Así los núcleos de Windows no cambian ni hay que volver a publicarlos.
- **Lo que en Windows la app hace desde fuera, aquí lo exporta el núcleo**: la zona horaria con la que lee la hora (`sslink_set_zone`) y las dos funciones de OpenGL que pide libretro, que tienen que ser código nativo.
- **El JIT de melonDS cierra la memoria que abre antes de volver a la app.** Si la deja abierta, Electron se cae en el siguiente JavaScript que V8 tenga compilado.
- **A más resolución, melonDS usa el modo `opengl`**, con un contexto sin ventana. Dos parches quitan las rendijas entre polígonos por las que lo descartó el ADR 0070: uno guarda la fracción de píxel de cada vértice, que ese modo redondea, y el otro dibuja los bordes de los polígonos donde aún se ve el fondo. Otros dos arreglan la niebla, que en un Mac no salía, y dibujan los contornos de los objetos, que melonDS quitó de ese modo porque no le iban bien: alguno sale de más, porque mira todos los píxeles y la DS solo los bordes de los polígonos.
- **El núcleo de 3DS dibuja con MoltenVK**, que lleva Vulkan a Metal y va a su lado. Sin él, rechaza el juego como un PC sin Vulkan 1.1.
- **La app se reparte en un `.dmg`** que crea `installer:macos`, para el procesador del Mac que lo hace. Lleva una firma «ad hoc», sin identidad: sin ninguna, Apple Silicon no la abre. El icono se dibuja entonces, a partir del de Windows, para no versionar otro binario.
- **No se publica ni se actualiza sola.** El actualizador de Electron pide en macOS una app firmada, y esa firma, una cuenta de pago de Apple. Tampoco envía estadísticas ni errores (ADR 0079): antes, `scrub.ts` tendría que saber cómo son las rutas de un Mac.
- **La app tiene menú solo en macOS, y es suyo.** Allí los atajos del sistema (Cmd+Q, Cmd+C, Cmd+V) salen del menú. El que pone Electron si no se le da otro también los trae, pero con recargar, el zoom, las herramientas de desarrollo y Cmd+W, que cerraría la partida. El nuestro no lleva nada que en Windows no se pueda hacer.
- **Las teclas del juego se sueltan con Cmd y al abrir el menú o una lista.** Mientras tanto macOS no avisa de las que se levantan, y una dirección se quedaría pulsada. Por lo mismo, Bloq Mayús no se puede asignar: solo avisa de cuándo se enciende y se apaga.
- **Los nombres de archivo se comparan como los compara su disco**: sin distinguir mayúsculas ni cómo va escrita una tilde. Se pasan a minúsculas y después a mayúsculas, y no solo a minúsculas como en Windows, porque para el disco «ß», «ẞ» y «SS» son lo mismo. «:» y «\» son aquí letras más, y una partida puede llevarlas en el nombre.

## Alternativas consideradas

- **Publicar también los núcleos de macOS y fijarlos por su huella**: es lo mejor para quien llega, que se ahorra compilar. Pide un workflow en un Mac de GitHub que los compile, los pruebe y los publique, y eso lo decide quien mantiene el proyecto. El día que lo haya, `fetch-core` los baja y lo demás no cambia.
- **Los núcleos oficiales de libretro para macOS**: cambian cada noche con la misma dirección (ADR 0016) y no llevan los parches. Sin ellos no se lee la memoria de la 3DS ni se puede fijar la hora, y el de DS cierra Electron.
- **Exportar esas funciones también en Windows**, para que haya una sola manera: obligaría a publicar otra vez los tres núcleos y a probarlos allí. Cabe el día que se cambien por otro motivo.
- **Solo 1×, por software**: ahorraba el contexto de OpenGL y sus parches, a cambio de no tener 2× ni 3× en el Mac.
- **Una app universal, para Intel y Apple Silicon**: el doble de tamaño y de compilación para algo que cada uno hace en su Mac.

## Consecuencias

- En Windows no cambia nada: ni los núcleos, ni sus huellas, ni el instalador.
- **La integración continua no mira macOS.** Un cambio puede romperlo y no se sabe hasta que alguien lo prueba en un Mac con `pnpm fetch-core && pnpm test`. Lo más probable es que pase al subir la versión de un núcleo: entonces hay que ver que los parches de `tools/core/macos` se aplican.
- Medido en un M3 Pro, sin ventana, con HeartGold y una partida en la calle de Pueblo Primavera:

  | Resolución | Dibujando todos | Dibujando 1 de cada 3 (la app a 3×) |
  |---|---|---|
  | 1× (por software) | 2,08 ms (8,0×) | 1,52 ms (11,0×) |
  | 2× | 2,76 ms (6,1×) | 2,16 ms (7,7×) |
  | 3× | 3,27 ms (5,1×) | 2,32 ms (7,2×) |

- Sin comprobar: un Mac con Intel. Con su gráfica puede fallar el 2× y el 3×: melonDS tiene abierto que su modo `opengl` rompe allí el 3D ([melonDS#1497](https://github.com/melonDS-emu/melonDS/issues/1497)).
- Quien descargue un `.dmg` hecho por otra persona tiene que permitirlo en los ajustes de macOS: sin una cuenta de pago de Apple, no hay otra manera.
- MoltenVK es Apache-2.0, que se puede repartir con la GPL-3.0, y va en el aviso de licencias.
