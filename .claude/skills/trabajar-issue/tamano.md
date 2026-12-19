# ¿Cabe en una sesión?

Una sesión no debe pasar de **500k tokens de contexto**: no se compacta, y cada turno vuelve a enviar todo lo anterior. Haz el cálculo antes de crear el worktree, con lo que ya sabes del issue y del código. Si sale **más de 400k**, divide el issue: las estimaciones se quedan cortas, y las rondas de revisión también ocupan.

## El cálculo

| Qué | Tokens |
| --- | --- |
| Arranque: reglas, skill, issue | 60k |
| Cada paquete que hay que leer o tocar | 15k |
| Cada 1000 líneas de diff estimadas, tests incluidos | 100k |
| Cada **incógnita del juego**: una dirección de memoria, una rutina o un formato que no está ya en `versions/*.json` ni resuelto en una rama `research/*` | 150k |
| Cada escenario de prueba con el juego (una pasada de headless, duo-battle o coop con sus capturas, reintentos incluidos) | 40k |
| Toca contratos (ADR, revisión completa) | 50k |

Está calibrado a grandes rasgos con las sesiones de los issues 74 y 76, que pasaron de 600k. Lo que más pesa es investigar la memoria del juego y probarlo: un issue con poco código y dos incógnitas ya no cabe.

## Cómo dividirlo

1. **Partes que se puedan unir por separado**: cada una con sus tests, sin romper `main` y, si se nota en el juego, con algo que se pueda probar. Cada parte debe salir de 400k o menos con el mismo cálculo.
2. **Lo que aún no se sabe del juego va primero.** Si las incógnitas solas no caben con el resto, la primera parte es la investigación: una rama `research/<tema>` con lo encontrado (direcciones, rutinas, formato) y sin código de la app.
3. **Crea los issues** en orden:
   ```bash
   gh issue create --title "<título del padre>: <parte>" --body "Parte <k> de #<n>. <qué entra y qué no, y cómo se prueba>
   Blocked by #<parte anterior>"
   ```
   Sin la etiqueta `ready-for-agent`: esa la pone el propietario. Después, en el issue padre, comenta la lista de partes con el cálculo de cada una.
4. **Díselo al propietario** en dos o tres líneas, con el cálculo del issue entero, y **sigue con la primera parte** desde el paso 1, con su número. Esa parte no lleva `ready-for-agent`, pero sale de un issue que sí la tenía: no preguntes por la etiqueta. Las demás esperan a que el propietario las marque.
5. **El padre sigue abierto.** El PR de la última parte lleva `Closes #<n>` además del suyo.

Apunta en la nota el cálculo y, si lo divides, las partes.
