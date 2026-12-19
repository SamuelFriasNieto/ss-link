# HG/SS · Omitir «VS» y el resultado sin perder los contadores

Investigación [#99](https://github.com/SamuelFriasNieto/ss-link/issues/99) para #77.
Análisis estático de SoulSilver España (IPGS) y Europa en inglés (IPGE).
Las dos versiones permiten usar los mismos cuatro cambios Thumb en el overlay 12.
El punto delicado es el estado 10. Devolver cero al entrar en su función
perdería el incremento del récord. Hay que ejecutar el bloque de estadísticas
entre dos saltos y devolver cero después.

## Cómo repetir la comprobación

Partí del [informe de #66](https://github.com/SamuelFriasNieto/ss-link/blob/research/hgss-combates-entre-jugadores/docs/research/hgss-combates-entre-jugadores.md)
para identificar las funciones y el significado de los campos. Los nombres de
pret corresponden a HeartGold US. Los desplazamientos de abajo son hexadecimales
desde el inicio del overlay descomprimido y sirven para contrastar estas dos
muestras. Para el motor se localiza cada bloque por huella (ADR 0008 y 0038).

1. Leer la ROM con `ndspy.rom.NintendoDSRom.fromFile`. Tomar
   `rom.loadArm9Overlays([12])[12]`, sus bytes `data` y su base `ramAddress`.
   Las dos imágenes miden `0x37380` bytes.
2. Buscar cada secuencia como bytes en orden de memoria, en todas las posiciones
   del overlay, incluidas las solapadas. En ambas ROM cada fila tiene una sola
   coincidencia, alineada a dos bytes.
3. Desensamblar en modo Thumb con Capstone desde cada entrada y desde el
   despachador en +0. Para el estado n, sumar a +24 el entero de 16 bits con
   signo en +22 + 2n (little endian). Seguir las llamadas de los estados 3, 5,
   10 y 13. Repetir sobre una copia en memoria con las sustituciones de abajo.
   Para un salto corto incondicional, el destino es la posición del salto más
   4 más el inmediato de 11 bits con signo multiplicado por 2.

| ROM | Base observada | SHA-256 de data |
| --- | --- | --- |
| IPGS | 02237900 | `bcf7593be7c0cc4e0cefdf1938b672cdf45fbae6f84876366622148d7abd13cf` |
| IPGE | 022378c0 | `5e17f171743c7651fc57862406d781453114ca91bd44db53685b550403dac710` |

| Marca | Offset en ambas | Huella en bytes |
| --- | --- | --- |
| A | 283c | `e06a0421014207d0424962581021114202d18021084203d0` |
| B | 29b0 | `e06a0421014207d04a4962581021114202d18021084203d0` |
| C | 2b3a | `38680421014208d0632189007a581021114202d18021084202d003b00020f0bd` |
| D | 2b86 | `7869052840d800187844c08800040014874474000a002e00520074005200` |
| E | 2c0e | `39680820084230d000243d1c201c` |

## Entrada al combate

El estado 3 llama a +2814 (`ov12_0223A0D4`). Inicializa los datos del combate
antes de A. Para los tipos 5 y 7 carga el overlay 5 aunque después, al faltar
MULTI, devuelve cero. El estado 5 llama a +29a0 (`ov12_0223A260`) y puede
abrir la presentación. Saltarse solo esta segunda parte dejaría la carga
anterior sin la descarga del estado 6.

En A+16 y B+16 (hexadecimal, +2852 y +29c6) sustituir cada `03 d0`
por `c0 46` (`mov r8,r8`). Así se cae en las dos salidas existentes
que llaman a `sub_0203A914` y devuelven cero, como con FRONTIER.
El recorrido queda **3 → 5 → 8 → 9**. No se entra en 4 ni en 6 y 7,
donde se inicia y se espera la sincronización 0x3D. Se conserva la
inicialización de +2814 y el tipo de combate original.

## Resultado y ficha

En el estado 1 siguen las llamadas de +90 y +aa para contar el combate
(índice local 21 o Wi-Fi 26, en decimal). En el estado 9, la rutina de
+0b7c aplica la máscara 0x3f y guarda el resultado en `setup+0x14`
(+0cb8 a +0cbe). Ambos pasos quedan antes de los cambios del estado 10.

El estado 10 llama a +2b30 (`ov12_0223A3F0`). Conservar el prólogo, la
obtención de setup en r7 y las condiciones de LINK, grabación y FRONTIER.

| Lugar | Sustitución en ambas muestras | Destino comprobado |
| --- | --- | --- |
| C+20 (+2b5a) | Reemplazar el BL completo con `14 e0 c0 46` | D (+2b86), lectura de winFlag |
| E (+2c0e) | Reemplazar `39 68` con `a1 e7` | C+1a (+2b54), liberar 12 bytes de pila, devolver 0 y restaurar registros |

El BL original de C+20 es `fd f5 1f f9` en ES y `fd f5 3f f9` en EN.
Ambos llaman a 0203769c. El primer salto evita consultar el puesto, cargar
el overlay 5 y reservar el bloque de pantalla en setup+198. El bloque D
solo necesita r7 de esa preparación. El segundo salto sale antes de usar
r4 y r6 para montar la pantalla. Así tampoco se llama a la entrada del
overlay 5 que lleva a la espera 0x3E descrita en #66.

Comprobé las seis entradas de la tabla de D en ambas imágenes. Los índices
de esta tabla se expresan en decimal. Las ramas que suman consultan
02039998 y llaman a 0202d0fc con las estadísticas de setup+144.

| winFlag | Entrada | Índice local | Índice Wi-Fi |
| --- | --- | --- | --- |
| 1 | +2ba4 | 22 | 27 |
| 2 | +2bc8 | 23 | 28 |
| 3 o 5 | +2bec | 24 | 29 |
| 0, 4 o mayor que 5 (sin signo) | E | sin suma | sin suma |

Todas confluyen en E. El retorno cero lleva al estado 13 tras destruir
el montón 5. Con pantalla se pasaría por 11 y 12 hasta 15. El **estado 13
sí consulta las evoluciones** (+3d2c). Su filtro acepta 1, 4 y 5.
Para el reto, #66 prevé 1, 2 o 3 incluso al huir. Comprobar esos valores
también al forzar el cierre y entregar marcas de subida para evolución
solo al ganador (#69). No confundir la EXP obtenida con el permiso de evolucionar.

## Condiciones para usarlo y pruebas pendientes

- Aplicar con writeCode solo al reto, con el overlay cargado antes del estado 3.
  Verificar juntas las cinco huellas, los destinos, el BL completo y los
  epílogos antes de escribir. Calcular los saltos entre marcas. Si falla
  alguna comprobación, dejar el código intacto y no ofrecer el reto.
  Restaurar los originales si continúa cargado y comprobar la recarga.
  Una modificación global afectaría a otros combates por conexión.
- #100 debe comprobar en dos juegos los estados 3, 5, 8, 9, 10 y 13,
  la ausencia de ambas pantallas y esperas, la liberación de recursos,
  los puestos en individual y doble y el retorno al mapa. Comparar la ficha
  antes y después en ambas consolas y repetir un combate en pareja.
  Revisar aparte el riesgo del historial de conexión en sub_0205087C
  señalado por #66. Estos saltos solo cubren el overlay 12.
- No se ejecutó el juego ni se usaron partidas. La comprobación de llamadas
  y destinos no demuestra el cambio efectivo de la ficha, su persistencia
  ni la seguridad del cierre. Quedan por probar la desconexión (#101),
  la evolución con EXP (#106) y otras ediciones, incluido HeartGold.
