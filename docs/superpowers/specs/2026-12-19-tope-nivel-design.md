# Tope de nivel en los combates (#72)

Ajustes → Juego ofrece el tope junto al reparto si el motor lo admite.
Cada ROM recuerda Apagado o Siguiente líder y un desfase entero de −50 a +50.
El motor cuenta los bits de ambas regiones y aplica el máximo acumulado de la tabla
hasta esa medalla. La ventana avisa la primera vez que se alcanza el tope en la sesión.

La ROM proporciona las curvas y el grupo de crecimiento de cada especie. Se busca
en el trozo 12 la comparación previa a los EVs y la suma posterior a los multiplicadores.
Se cambia la primera a menor estricto y se limita la segunda a la diferencia positiva
con el umbral. El importe mostrado y el aplicado deben coincidir. Al apagar se restauran
las instrucciones. Sin huellas únicas o espacio libre se evita instalar el código.

En pareja se descuenta lo concedido a cada Pokémon desde el comienzo del combate
antes de la siguiente entrega. Los que llegan al límite siguen contando en el divisor.
No se transmite el ajuste ni se cambia la subida de nivel fuera del combate.

Se comprueban los límites, las dos entregas de Totodile, la persistencia, la ausencia
de capacidad y las instrucciones Thumb. Las pruebas con copias de SoulSilver ES y EN
cubren el reparto, la pareja con ajustes distintos y la vuelta a la partida.
