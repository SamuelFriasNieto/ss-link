# Hora del juego (diseño corto)

- Fecha: 2026-12-13
- Estado: aprobado (2026-12-13)
- Parte de: `main` con el PR #13 integrado

## Intención

El usuario quiere un selector en la barra, como el «Time of day» de LinkCable (mandó una captura), para poner el juego de mañana, de día, de tarde o de noche, o que siga la hora del PC. La hora elegida **se queda fija** (lo decidió él).

No ha dicho para qué la quiere cambiar. Lo que sigue marcado como «propuesta» es decisión nuestra y se puede corregir.

## Lo que verá el usuario

```
[SoulSilver] [Guardado hace 5 min] [Estado 1] │ [4× ▾] [Sonido] [◷ Noche] [⛶] …
                                                        ┌───────────────────────┐
                                                        │ [Seguir mi reloj]     │
                                                        │ [Mañana] [Día]        │
                                                        │ [Tarde]  [Noche]      │
                                                        │ Cambia la hora, no la │
                                                        │ fecha.                │
                                                        └───────────────────────┘
```

- El botón lleva el icono de un reloj y dice «Hora» cuando el juego sigue el PC, o la franja elegida («Noche») cuando no. Así se ve sin abrirlo que la hora está cambiada (propuesta).
- Al elegir, el juego cambia al momento, sin reiniciar. El panel sigue abierto, se cierra con Esc o al pulsar fuera, y el teclado vuelve al juego, como en «Sonido».
- Se recuerda entre sesiones y vale para todos los juegos, como el resto de la barra. Sin juego cargado también se puede elegir (propuesta).
- De fábrica: «Seguir mi reloj».

## Cómo se comporta

| Elección | Hora del juego | En HeartGold y SoulSilver |
|---|---|---|
| Seguir mi reloj | la del PC | según la hora |
| Mañana | 8:00–8:59 | franja de 4 a 10 |
| Día | 13:00–13:59 | franja de 10 a 17 |
| Tarde | 18:00–18:59 | franja de 17 a 20; los salvajes son los del día |
| Noche | 22:00–22:59 | franja de 20 a 4 |

- **Fija es la hora.** Los minutos y los segundos son los del PC: el concurso de captura de bichos cuenta minutos de reloj y con todo parado no terminaría (propuesta).
- **La fecha es siempre la del PC.** Los eventos diarios ni se repiten ni se pierden.
- **«Seguir mi reloj» pasa a ser exacto.** Hoy el juego coge la hora al cargar la ROM y luego corre a la velocidad del juego; tras cargar un estado, vuelve a la hora del estado. Con el cambio, la hora es la buena a cualquier velocidad y después de cargar un estado.
- **Consecuencia:** lo que el juego mide con el reloj ya no se acelera. A 4×, el concurso dura 20 minutos reales y no 5.
- **Adelantar la hora cuenta como tiempo pasado** para el juego: pasar de «Día» a «Noche» en pleno concurso lo termina. Atrasarla no hace nada.
- **No salta la penalización** de HG/SS por cambiar el reloj de la consola: solo mira el desfase apuntado en la consola y su dirección MAC, y ninguno cambia.
- Es de cada jugador. No viaja por la sala.

## Lo que se ha comprobado

Prueba desechable sin ventana, con el SoulSilver del usuario y una copia de su partida:

- Las cinco opciones cambian la hora que el juego tiene en memoria, y el mapa cambia de luz. Cuatro de los cinco cambios se vieron antes de 16 fotogramas (un cuarto de segundo) y el otro antes de 136 (algo más de dos). La fecha no se mueve.
- Cambiarla tarda 0,1 ms.
- Sin el cambio, tras 1356 fotogramas emulados deprisa el juego iba 18 s por delante del PC.

Lo de las franjas, los eventos diarios, el concurso y la penalización sale de leer el código de pret/pokeheartgold, no de jugarlo. **Sin probar:** dentro de Electron, donde corre la app.

## Enfoques considerados

1. **Cambiar la hora que lee el emulador (elegido por el usuario).** Con `melonds_start_time_mode = sync`, melonDS DS pone en cada fotograma la hora local que le da `msvcrt.dll`. Se le cambia la zona horaria a esa biblioteca. Instantáneo, no toca el juego ni la partida y vale para cualquier juego de DS. A cambio, depende de un detalle del núcleo, que está fijado en la versión 1.4.0.
2. **Retocar la hora dentro de un estado de guardado.** Probado: funciona, pero da un tirón de 30–40 ms al cambiar y otro cada hora para seguir en la franja, y el reloj sigue corriendo de más a 4×.
3. **Escribir en la memoria del juego.** HG/SS tiene su propia función para congelar la hora, pero solo vale para esos juegos y hay que localizar la dirección en cada versión.

Las opciones de hora del núcleo, sin más, solo se aplican al arrancar el juego.

## Piezas

- **Puerto `Emulator`:** gana `setClockHour(hour: number | null): void`. Con un número, la hora de la consola se queda en esa; con null, sigue al PC. Puerto cambiado: lleva **ADR 0026**.
- **`adapter-libretro-desktop`:** arranca el núcleo con el reloj sincronizado y recalcula el desfase cuando cambia la hora del PC (cada hora, a medianoche o con el cambio de horario). Al descargar, deja la zona horaria como estaba.
- **Protocolo con la ventana:** orden nueva `{ t: 'clock', time }`, con una de las cuatro franjas o null. El motor la valida y la traduce a la hora de la tabla.
- **Barra:** el menú nuevo en `Toolbar.tsx`, su icono y un ajuste más en `settings.ts`.

## Cómo sabremos que funciona

- Un test con el núcleo de verdad elige una franja y comprueba la hora que lee la consola. Si una versión nueva del núcleo rompe el truco, falla. Se repite dentro de Electron.
- Tests del cálculo del desfase: medianoche, cambio de hora en punto, horario de verano y cualquier zona horaria.
- En la app, con una copia de la partida: las cinco opciones, a 1× y a 4×, y tras cargar un estado.

## Fuera de alcance

- Elegir una hora exacta o cambiar la fecha.
- Una hora común para toda la sala.
- Un atajo de teclado.
- Ajustar las franjas a juegos que usan otras (Negro y Blanco las cambian con la estación).

## Lo que sería un fracaso aunque funcione

- Que cambiar la hora estropee la partida guardada o adelante los eventos diarios.
- Que se quede en «Noche» sin que el jugador se dé cuenta.
- Que la hora de los mensajes del chat o de «Guardado hace…» salga cambiada.
