# 0080. Núcleo de GBA: mGBA, compilado por nosotros

- Fecha: 2026-12-29
- Precisado por 0081: en macOS el núcleo se compila en cada Mac, con las herramientas de Xcode, el mismo parche y otro para la hora.

## Contexto

La Game Boy Advance (#481) necesita su emulador: una DLL de libretro que cargue `LibretroCore`, que deje leer y escribir la memoria del juego y que se pueda distribuir con ss-link.

mGBA cumple las tres cosas. Con Pokémon Esmeralda, la RAM y la ROM llegan por `SET_MEMORY_MAPS`, y va a unas 20 veces la velocidad normal. Pero su DLL oficial para libretro se vuelve a compilar cada noche y se publica siempre en la misma dirección: no se puede fijar por su huella, que es como todos usan el mismo núcleo (ADR 0016).

## Decisión

- **Usamos mGBA**, del repositorio de libretro (`libretro/mgba`), de donde salen sus DLL oficiales. Fijado a un commit, el mismo que se probó con Esmeralda.
- **Lo compilamos y lo publicamos nosotros**, como los de DS y 3DS (ADR 0032 y 0073): `tools/core/mgba` dice de qué código sale, y `core-mgba.yml` lo compila, lo prueba y publica su release. Es un workflow aparte, para que tocar un núcleo no compile ni publique otro.
- **Un solo parche, para el sonido acelerado** (#489, ADR 0021). Parte del sonido de la consola lo hacen cuatro canales del chip, y su tono más grave está muy cerca de las notas que usan los juegos: con el juego a 4× o 5×, frenadas no caben, y sus volúmenes automáticos tampoco. En mGBA un solo número marca el compás de los cuatro. El parche deja que el juego lo cambie escribiendo en `0x0400008C`, que la consola no usa. Va por ahí, y no por una función del núcleo, porque así cambia en el mismo instante que el resto del sonido, que lo frena el código que ponemos en la copia de la ROM. Un juego que no escriba ahí suena igual que en el mGBA oficial.
- **Su versión acaba en `-sslink.N`**: dice quién lo compiló. mGBA la saca de una etiqueta de git, así que no hace falta un parche.
- **Se compila con MINGW64**, como el oficial. mGBA le pregunta la hora a `msvcrt.dll`, la biblioteca de C cuya zona horaria cambia la hora fija (ADR 0026). `build.sh` no empaqueta uno que use otra.

## Alternativas consideradas

- **Guardar en nuestras releases una DLL oficial**: menos trabajo, pero no sabríamos volver a hacerla, y el día que haga falta un parche habría que montar la compilación igualmente.
- **Bajar la oficial de cada noche**: cada uno tendría un núcleo distinto, y la descarga fallaría en cuanto cambiara.
- **El código de `mgba-emu/mgba`, el original**: es el mismo emulador, pero no es el que se ha probado ni de donde compila libretro.
- **Frenar el chip sin parche**: con las notas graves una octava más arriba, o tocándolas como muestras desde el programa de sonido del juego. Lo primero desafina, y lo segundo es reescribir medio programa y suena distinto.
- **VBA-M o gpSP**: no se han probado. mGBA ya daba todo lo que hacía falta.

## Consecuencias

- mGBA es MPL-2.0, no GPL-3.0 como los otros dos: el aviso del instalador tiene que decir la licencia de cada núcleo, y dónde está su código.
- La integración continua no puede tener juegos: `mgba.test.ts` prueba que el núcleo carga, que es el nuestro y que ejecuta un programa hecho allí mismo. Un juego de verdad se prueba a mano al cambiar de versión.
- Los parches van en `tools/core/mgba/patches`, como en los otros. Cambiar uno sube `SSLINK_BUILD`.
