# Dificultad de la pareja

Según #52, #65 y #75, Ajustes → Juego muestra la dificultad y dos desfases independientes.
La pareja recuerda la última edición completa. Se valida en la sala y al recuperar la pareja.
Normal y ambos desfases apagados conserva el combate original. De fábrica ambos valen −2.

El compañero comunica en `here` el nivel más alto de sus participantes, ya elegidos.
El retado toma el menor de los dos máximos y fija las opciones al empezar.
Sin nivel del compañero se omite la igualación. Sin soporte del motor se ocultan los controles.

Dentro de la copia reversible de `asChallenged` se amplía cada jefe desde la ROM,
se reparte el equipo o se presta un segundo Pokémon y se suben solo los que queden por debajo.
Un jefe solo tiene seis plazas y con otro entrenador tiene tres. Cada añadido recibe
movimientos de nivel, incluso si los originales tenían movimientos propios.
El premio se calcula antes y la experiencia depende de quienes combatieron.

Se prueban selección, llamadas, sincronización y persistencia. Con SoulSilver ES y EN
se contrastan las tablas, se juega con dos copias y se comprueba guardado y recarga.

## Contraste con las dos ROM de SoulSilver

Para reproducir el cálculo histórico de #64 se limita cada fila a la primera
fuente, con las cuatro primeras chicas kimono por separado y el Rival de quien
eligió Cyndaquil. En ES y EN coinciden 25 de las 26 filas. En Azalea esa fuente
solo añade Magnemite. Gastly y Zubat ya forman parte del equipo.

Con la regla final de #65 las tres variantes de Azalea reciben Magnemite y
Sneasel en Hard, y también Kadabra en Harder, a nivel 18. Las cinco chicas
kimono recorren el círculo completo y reciben dos o cuatro Pokémon a nivel 38.
Protón (486 → 706) y Petrel (488 → 487) tienen fuente, pero las especies
ya están en su equipo al ajustar la evolución. No se repiten para llenar huecos.

Los casos `Hard` y `Harder` de `tools/duo-battle` sustituyen al entrenador
del reto por Pegaso mientras espera. El retado usa los números del combate
en memoria. El aviso inicial conserva el nombre del entrenador que retó.
Con dos copias de `totodile-segundo` y un desfase de +1, se comprueban cuatro o
seis Pokémon a nivel 15. Se fuerza una derrota dejando un PS, se compara cada
cartucho byte a byte antes de guardar y se reabre cada guardado en un proceso
nuevo para comparar entrenador, dinero y equipo.
