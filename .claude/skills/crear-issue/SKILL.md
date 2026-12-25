---
name: crear-issue
description: Documenta un bug, una idea o una tarea de ss-link en un issue de GitHub, tras un vistazo rápido al código, y lo publica con sus etiquetas. Úsala cuando el usuario escriba /crear-issue, pida crear, abrir, apuntar o subir un issue, o quiera dejar anotado para más tarde un fallo, una mejora o una idea («apunta esto», «que no se nos olvide», «reporta este bug»), aunque no diga «issue». No es para arreglarlo ahora, ni para implementar un issue que ya existe (eso es trabajar-issue).
---

# Crear un issue

El resultado es un issue publicado que otra persona, u otra sesión con `/trabajar-issue`, entiende sin haber estado en esta conversación. Aquí solo se documenta: no cambies código, no crees ramas y no arranques el juego.

## 1. Entiende qué se pide

Saca lo que puedas de la conversación y de las capturas. Si hay varias cosas independientes, haz un issue por cada una, para que se puedan cerrar por separado.

Pregunta solo si sin la respuesta no se sabe de qué trata el issue, y todo en un mismo mensaje. Lo demás que falte (la versión del juego, si pasa siempre…) va en «Por aclarar»: un issue incompleto se completa después, y una idea que no se apuntó se pierde.

## 2. Busca si ya existe

```bash
gh issue list --state all --search '<dos o tres palabras clave>' --json number,title,state,labels
```

Prueba también con un sinónimo o con el nombre del panel o del paquete.

- **Hay uno abierto que trata lo mismo**: no crees otro. Enséñaselo al usuario y ofrécele añadir lo nuevo en un comentario.
- **Hay uno cerrado y el fallo ha vuelto**: crea el nuevo y cita el anterior.
- **Hay relacionados**: cítalos con `#<n>`. Si este no se puede empezar hasta que se cierre otro, escríbelo en una línea aparte como `Blocked by #<n>`: es lo que busca `/trabajar-issue` para no empezar antes de tiempo.

## 3. Echa un vistazo al código

Es un vistazo, no una investigación: unas pocas búsquedas y lecturas para situar el tema. Basta con saber:

- qué paquetes toca, y uno o dos archivos por los que empezar;
- en un bug, si la causa salta a la vista;
- en una mejora, si ya hay algo parecido y si parece tocar un contrato (puerto, capacidad, formato de red o partida guardada), porque eso cambia cómo se trabaja.

Para cuando lo sepas, o cuando veas que hace falta depurar o probar con el juego: eso es de quien coja el issue. Separa siempre lo que has comprobado de lo que supones, porque quien lo lea partirá de ahí y una suposición escrita como un hecho le hará perder el tiempo.

## 4. Redáctalo

En español (en inglés si es para quien quiera colaborar: `good first issue` o `help wanted`), con el título concreto y sin prefijos como `feat:` o `[BUG]`: el tipo ya lo dice la etiqueta. Si afecta a una parte o a un juego concretos, empieza por ahí.

- Bug: lo que se ve mal. «Rival en combate: los Pokémon no se desvelan al salir con dificultad aumentada».
- Mejora: lo que habrá. «Panel de salvajes: buscador por todos los mapas».

Usa solo las secciones que tengan algo que decir. Una idea pequeña cabe en dos párrafos.

**Bug**

```markdown
## Qué pasa
<lo que se ve y lo que debería verse, con el ejemplo concreto: juego, versión, situación>

## Cómo reproducirlo
<pasos, si se conocen>

## Por dónde empezar
<archivos, y la causa: «comprobado en el código» o «hipótesis, por confirmar»>

## Por aclarar
<lo que no se sabe>
```

**Mejora o idea**

```markdown
<qué se quiere y para qué, en un párrafo>

## Lo que vería el jugador
<comportamiento; sin inventar detalles que el usuario no ha dado>

## Por dónde empezar
<paquetes, algo parecido que ya exista, y si parece tocar un contrato>

## Fuera de este issue
<solo si el usuario ha puesto límites>

## Por aclarar
<decisiones abiertas>
```

Para una tarea (documentación, herramientas, limpieza), di qué hay que hacer, por qué y cuándo se da por terminada.

No propongas un diseño cerrado: se acuerda al empezar a trabajarlo. Si se te ocurre un enfoque, ponlo como propuesta.

**El repositorio es público.** Quita rutas del equipo (`C:\Users\…`), correos, códigos de sala, nombres de personas y cualquier otro dato personal, también de los registros que pegues. No adjuntes ni enlaces ROMs ni partidas. Si el usuario ha dado una captura, describe lo que se ve y dile que puede arrastrarla al issue en la web.

## 5. Elige las etiquetas

| Etiqueta | Cuándo |
| --- | --- |
| `bug` | Algo que ya existe funciona mal |
| `enhancement` | Algo nuevo, o que lo que hay haga más |
| `documentation` | Solo cambia documentación |
| `accessibility` | Además de `bug` o `enhancement`, si es una barrera para personas con discapacidad |

Lo normal es una sola. Si ninguna encaja (una tarea interna, por ejemplo), publícalo sin etiqueta. Si dudas de si existe alguna mejor, mira `gh label list`; no crees etiquetas nuevas.

`ready-for-agent` la pone solo el propietario, cuando decide que el issue está listo. No la pongas ni la nombres en el cuerpo: una regla `deny` bloquea la orden entera. Tampoco pongas `needs-human` (marca un issue que espera una decisión del propietario), `agente-trabajando` (de los agentes autónomos, ya retirados: ADR 0054), `wayfinder:*` ni `autorelease:*` (las ponen otras herramientas).

## 6. Publícalo

Si el usuario ha pedido un issue de forma expresa (`/crear-issue`, «crea un issue», «reporta este bug»), eso ya es pedir que se suba: no esperes otra confirmación. Si solo ha dicho algo como «apunta esto» o «que no se nos olvide», o quiere verlo antes, enséñale el borrador y espera su visto bueno: el repositorio es público y quizá solo quería una nota.

Con Bash, y con comillas simples en el título y en `'FIN'` para que no se interpreten `$` ni los acentos graves. Un apóstrofo en el título cierra las comillas: escríbelo `'\''` (`'Farfetch'\''d: …'`). En el cuerpo no hace falta.

```bash
gh issue create --title '<título>' --label <etiqueta> --body-file - <<'FIN'
<cuerpo>
FIN
```

Si falla, dilo con el error y deja el texto en la conversación para no perderlo.

Termina con el enlace, la etiqueta que has puesto y lo que ha quedado por aclarar, en dos o tres líneas. No empieces a implementarlo.
