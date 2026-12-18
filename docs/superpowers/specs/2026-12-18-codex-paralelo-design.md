# Codex y ejecución paralela

Se conserva el arranque manual de ADR 0045. Un solo proceso toma el cerrojo, recupera el trabajo anterior y consulta GitHub. Cada tanda reserva hasta el menor de los límites de concurrencia y presupuesto restante. Se excluyen dependencias abiertas, grupos incompatibles configurados y rutas declaradas en común. El trabajo sin declaración se considera independiente salvo grupo conocido. Los arreglos de CI se hacen solos. Se espera a todos antes de volver a seleccionar o liberar el cerrojo. Una cuota agotada pausa la tanda siguiente.

Cada proceso usa su rama, worktree y log. Codex recibe por entrada estándar el ticket y las referencias del propietario. Trabaja con escritura local y sin red en el shell. El proceso padre prepara el commit, ejecuta la puerta normal y entrega al revisor de solo lectura los valores que esta pide. Solo publica tras superar los controles. El agente no necesita permisos de GitHub. Se mantienen los controles de PR y CI del ADR 0045.

Las pruebas deben cubrir la selección concurrente, cuotas, dependencias, fallos parciales, salida incompleta, revisión y simulación sin efectos remotos. Se verifica el ejecutable instalado con una petición inocua.
