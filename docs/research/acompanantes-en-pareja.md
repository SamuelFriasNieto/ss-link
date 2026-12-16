# Que el compañero ocupe el sitio de un acompañante de la historia (HG/SS)

- Fecha: 2026-12-16
- Ticket: [#63](https://github.com/SamuelFriasNieto/ss-link/issues/63), del mapa [#45](https://github.com/SamuelFriasNieto/ss-link/issues/45). Decisión de partida: [#50](https://github.com/SamuelFriasNieto/ss-link/issues/50).
- Fuentes: [pret/pokeheartgold](https://github.com/pret/pokeheartgold) en el commit `cc6319b4`, y el motor de ss-link en `main` (`3ee8071`).
- **Sin comprobar con la ROM:** en esta sesión no había ROM (`SS_LINK_RECURSOS` sin definir). Todo sale de leer pret y nuestro código.


## Resumen

- **Son dos combates**, los dos con el comando de guion `MultiBattle`: Lance contra Atenea y un recluta en la guarida Rocket (B2F), y el rival contra Lance y Débora en la Guarida del Dragón (tras el rival del Mt. Moon, ya en Kanto). No hay más: el modo «escolta» que también pone un acompañante existe en el código pero ningún guion lo enciende.
- **El tipo de combate es `TRAINER | DOUBLES | MULTI | AI` (`0x4B`).** `NOT_OURS` lo deja fuera por los bits `MULTI` y `AI`.
- **Es viable con el combate en pareja que ya existe y con un solo código.** Los rivales son dos entrenadores, uno a cada lado, como en un combate de dos entrenadores que ya se retiene. Basta retener también ese tipo exacto y, al convertirlo, quitar al acompañante del lado del retado. No hace falta ninguna huella nueva: el tipo y los campos son del juego, no de una versión.
- **El guion no cura ni antes ni después**, y **el combate se puede perder** como uno normal: el guion lleva al Centro Pokémon y deja repetirlo. Que el compañero ocupe el sitio de Lance o del rival no cambia nada de eso.

## Los combates con acompañante

| Mapa | Guion | Acompañante (su equipo) | Rivales | Tipo |
| --- | --- | --- | --- | --- |
| Guarida Rocket B2F (`MAP_TEAM_ROCKET_HEADQUARTERS_B2F`, 248, `D35R0103`) | `scr_seq_D35R0103_003`, al pisar una casilla con `VAR_UNK_40AC == 8` | Lance, entrenador 675 `PKMN_TRAINER_LANCE_LANCE`: **un Dragonite nv. 40** | Atenea (479 `EXECUTIVE_ARIANA_ARIANA_2`: Arbok 25, Gloom 25, Murkrow 27) y un recluta (499 `TEAM_ROCKET_GRUNT_25`: Drowzee 18, Grimer 20) | `0x4B` |
| Guarida del Dragón (`MAP_DRAGONS_DEN`, 253, `D44R0102`) | `scr_seq_D44R0102_004`, al pisar una casilla con `VAR_UNK_40FC == 1` | El rival, 735/736/737 `PARTNER_RIVAL_1/2/3` según tu inicial: Meganium, Typhlosion o Feraligatr nv. 60, Crobat 58 y Gengar 56 | Lance (733 `CHAMPION_LANCE_3`: Gyarados 68, Charizard 68, Dragonite 75) y Débora (734 `LEADER_CLAIR_CLAIR_3`: Dragonair 52, Kingdra 56, Dragonite 60). Los dos llevan dos Restaurar Todo | `0x4B` |

Fuentes:

- Los comandos: [`MultiBattle` en la guarida](https://github.com/pret/pokeheartgold/blob/cc6319b4efcdd98a80d9e13f38849f9e1150dacb/files/fielddata/script/scr_seq/scr_seq_0090_D35R0103.s#L369) y [los tres de la Guarida del Dragón](https://github.com/pret/pokeheartgold/blob/cc6319b4efcdd98a80d9e13f38849f9e1150dacb/files/fielddata/script/scr_seq/scr_seq_0111_D44R0102.s#L422-L432). Los dos guiones empiezan en [D35R0103:313](https://github.com/pret/pokeheartgold/blob/cc6319b4efcdd98a80d9e13f38849f9e1150dacb/files/fielddata/script/scr_seq/scr_seq_0090_D35R0103.s#L313) y [D44R0102:358](https://github.com/pret/pokeheartgold/blob/cc6319b4efcdd98a80d9e13f38849f9e1150dacb/files/fielddata/script/scr_seq/scr_seq_0111_D44R0102.s#L358).
- Qué los dispara: casillas de [`234_D35R0103.json`](https://github.com/pret/pokeheartgold/blob/cc6319b4efcdd98a80d9e13f38849f9e1150dacb/files/fielddata/eventdata/zone_event/234_D35R0103.json#L433) y [`239_D44R0102.json`](https://github.com/pret/pokeheartgold/blob/cc6319b4efcdd98a80d9e13f38849f9e1150dacb/files/fielddata/eventdata/zone_event/239_D44R0102.json#L295).
- Qué rival sale, por la inicial: [`VAR_OBJ_0`, D44R0102:106-120](https://github.com/pret/pokeheartgold/blob/cc6319b4efcdd98a80d9e13f38849f9e1150dacb/files/fielddata/script/scr_seq/scr_seq_0111_D44R0102.s#L106-L120). `VAR_UNK_40FC` pasa a 1 al vencer al rival en el Mt. Moon ([D02R0101:54](https://github.com/pret/pokeheartgold/blob/cc6319b4efcdd98a80d9e13f38849f9e1150dacb/files/fielddata/script/scr_seq/scr_seq_0007_D02R0101.s#L54)), que es nuestro jefe `rival-mt-moon` (`story/bosses.ts`).
- Los números de entrenador: [`trainers.h`](https://github.com/pret/pokeheartgold/blob/cc6319b4efcdd98a80d9e13f38849f9e1150dacb/include/constants/trainers.h#L484) (479, 499, 675, 733-737). Los equipos: `files/poketool/trainer/trainers.json`, en esos índices.

Lo que no cuenta:

- La Torre Batalla en multi con un acompañante de la IA ([`BattleTowerSetUpMultiBattle`](https://github.com/pret/pokeheartgold/blob/cc6319b4efcdd98a80d9e13f38849f9e1150dacb/files/fielddata/script/scr_seq/scr_seq_0069_D31R0201.s#L951)) es de la Frontera (`FRONTIER` en el tipo). Queda fuera, como hasta ahora.
- **El modo escolta** (`SetEscortMode`, «follower»): `TrainerBattle` y los salvajes meterían en el combate al entrenador que te sigue ([scrcmd_battle.c:109-113](https://github.com/pret/pokeheartgold/blob/cc6319b4efcdd98a80d9e13f38849f9e1150dacb/src/scrcmd_battle.c#L109-L113), [encounter_check.c:281](https://github.com/pret/pokeheartgold/blob/cc6319b4efcdd98a80d9e13f38849f9e1150dacb/src/field/encounter_check.c#L281)), pero ningún guion de HG/SS llama a `SetEscortMode`, y el propio pret lo apunta: «Never true in HGSS» ([field_control.c:200](https://github.com/pret/pokeheartgold/blob/cc6319b4efcdd98a80d9e13f38849f9e1150dacb/src/field/field_control.c#L200)).

## Las preguntas del ticket

### 1. Qué combates, con qué tipo y qué equipo saca el acompañante

Los de la tabla. `MultiBattle` llama a `SetupAndStartTrainerBattle` con el acompañante como `followerTrainerNum` ([scrcmd_battle.c:117-126](https://github.com/pret/pokeheartgold/blob/cc6319b4efcdd98a80d9e13f38849f9e1150dacb/src/scrcmd_battle.c#L117-L126)). Con dos rivales distintos y acompañante, el tipo es `TRAINER | DOUBLES | MULTI | AI` ([encounter.c:701-706](https://github.com/pret/pokeheartgold/blob/cc6319b4efcdd98a80d9e13f38849f9e1150dacb/src/encounter.c#L701-L706); los bits, en [battle.h:134-167](https://github.com/pret/pokeheartgold/blob/cc6319b4efcdd98a80d9e13f38849f9e1150dacb/include/constants/battle.h#L134-L167)). El acompañante va en `trainerId[BATTLER_PLAYER2]`, el hueco 2 ([encounter.c:719-721](https://github.com/pret/pokeheartgold/blob/cc6319b4efcdd98a80d9e13f38849f9e1150dacb/src/encounter.c#L719-L721)), y su equipo se crea con los demás desde los datos de entrenador ([trainer_data.c:28-41](https://github.com/pret/pokeheartgold/blob/cc6319b4efcdd98a80d9e13f38849f9e1150dacb/src/trainer_data.c#L28-L41)). El último byte del comando (siempre 1 en los dos) pone `unk1CC[2] = 0` ([encounter.c:727-731](https://github.com/pret/pokeheartgold/blob/cc6319b4efcdd98a80d9e13f38849f9e1150dacb/src/encounter.c#L727-L731)). Parece decir qué Pokémon del acompañante ya está fuera de la Poké Ball, como el Dragonite que anda con Lance (deducido).

### 2. ¿Se pueden convertir al combate en pareja que ya existe, por huella y con un solo código?

**Sí, con dos cambios pequeños, y sin huellas nuevas.**

Hoy se retiene en `encounter` (`enc_start`, [program.ts:538-556](../../packages/engines/pokemon-hgss/src/duo-battle/program.ts#L538-L556)) cualquier combate con `TRAINER` y sin bits fuera de `TRAINER | DOUBLES | TAG` ([program.ts:89-93](../../packages/engines/pokemon-hgss/src/duo-battle/program.ts#L89-L93)). `0x4B` se queda fuera por `MULTI` y `AI`.

Lo que hay que cambiar:

1. **Retener también el tipo exacto `0x4B`.** Hay que comparar el número entero, no añadir bits a la máscara: la Torre Batalla con acompañante es `0xCB` (lleva además `FRONTIER`) y debe seguir fuera. Son unas pocas instrucciones más en el Thumb de `enc_start`.
2. **Al convertirlo (`asChallenged`), sacar al acompañante del hueco 2** antes de `become`: poner `trainerIds[2]` a 0 y `unk1CC[2]` a `0xFF`, su valor de fábrica ([battle_setup.c:60](https://github.com/pret/pokeheartgold/blob/cc6319b4efcdd98a80d9e13f38849f9e1150dacb/src/battle/battle_setup.c#L60)). Ese campo está en `0x1CC` del `BattleSetup`, según el nombre que le da pret (deducido). Lo demás ya lo pisa el código actual:
   - `allySide` (`BattleSetup_SetAllySideBattlersToPlayer`) copia la ficha del jugador encima de la de Lance en `trainer[2]` ([battle_setup.c:566-570](https://github.com/pret/pokeheartgold/blob/cc6319b4efcdd98a80d9e13f38849f9e1150dacb/src/battle/battle_setup.c#L566-L570)).
   - El equipo del hueco 2 llega por la conexión: las funciones de intercambio que llama el arranque del combate por conexión mandan y copian fichas (`0x34` bytes, como `TRAINER_SIZE`) y equipos con `Party_Copy` ([asm/unk_02074E5C.s, `sub_0207531C`…`sub_020753D4`](https://github.com/pret/pokeheartgold/blob/cc6319b4efcdd98a80d9e13f38849f9e1150dacb/asm/unk_02074E5C.s#L768-L915)). Es como recibe hoy el retado el equipo del compañero en un combate de dos entrenadores (deducido del ensamblador, sin descompilar).
   - Todo esto entra en la copia `undo` del setup. Si nadie se une, «Pelear a solas» lo deja como estaba y el juego sigue con Lance o el rival, como pide #50.

El resto ya vale tal cual:

- **Los rivales:** con dos entrenadores, `hold` coge los ids de los huecos 1 y 3 ([duel.ts:382-389](../../packages/engines/pokemon-hgss/src/duo-battle/duel.ts#L382-L389)). Son Atenea y el recluta, o Lance y Débora, uno a cada lado, sin `split` ni `addSpare`.
- **El compañero** monta su combate con esos dos entrenadores (`asPartner`, [duel.ts:416-460](../../packages/engines/pokemon-hgss/src/duo-battle/duel.ts#L416-L460)) y no necesita saber que había un acompañante.
- **El premio:** el del juego con acompañante es el mismo que con dos entrenadores, `CalcPrizeMoney` de los huecos 1 y 3 ([battle_command.c:2211](https://github.com/pret/pokeheartgold/blob/cc6319b4efcdd98a80d9e13f38849f9e1150dacb/src/battle/battle_command.c#L2211) y [2236](https://github.com/pret/pokeheartgold/blob/cc6319b4efcdd98a80d9e13f38849f9e1150dacb/src/battle/battle_command.c#L2236)). Es lo que ya calcula `prizeOf` con dos entrenadores.
- **Los objetos de los rivales:** ni con un acompañante de la IA ni en nuestro modo por conexión los usan, porque los dos tipos caen en la excepción de [battle_controller_player.c:3946](https://github.com/pret/pokeheartgold/blob/cc6319b4efcdd98a80d9e13f38849f9e1150dacb/src/battle/battle_controller_player.c#L3946) (`NO_EXP | AI`). Los dos Restaurar Todo de Lance y Débora no se usan en ningún caso: no cambia nada.
- **La experiencia:** con acompañante el juego sí la da. En pareja la reparte `gains.ts`, como en los demás combates.
- **Un solo código:** los bits de tipo, el hueco 2 y el `BattleSetup` son estructuras del juego, iguales en HeartGold y SoulSilver y en todos los idiomas. Los guiones y los equipos son datos de la ROM que no leemos. `versions/*.json` no cambia, y `tools/duo-battle/one-code.test.ts` sigue valiendo.

Para la interfaz (opcional): que la invitación diga «ocupas el sitio de Lance» pide el nombre del acompañante en `invite`. Es un cambio del formato de red (ADR 0040) y llevaría revisión completa. Sin él, la invitación dice lo mismo que hoy («Un entrenador ha retado a Ana»), con los nombres de los dos rivales.

### 3. Qué hace el guion antes y después, y si cambia algo que el compañero ocupe el sitio

**Guarida Rocket** ([D35R0103:313-444](https://github.com/pret/pokeheartgold/blob/cc6319b4efcdd98a80d9e13f38849f9e1150dacb/files/fielddata/script/scr_seq/scr_seq_0090_D35R0103.s#L313-L444)):

- **Antes:** aparecen Atenea y el recluta, entra Lance con su Dragonite y hablan. **No cura.** Lance te cura en otro guion, `scr_seq_D35R0103_000` ([línea 101](https://github.com/pret/pokeheartgold/blob/cc6319b4efcdd98a80d9e13f38849f9e1150dacb/files/fielddata/script/scr_seq/scr_seq_0090_D35R0103.s#L101)), que deja `VAR_UNK_40A9 = 1`, bastante antes.
- **Si ganas:** diálogo, se esconden Atenea y los reclutas, y Lance habla contigo y se queda esperando más adelante. Pone `VAR_UNK_40AC = 9`, `VAR_UNK_40A9 = 4` y las banderas ([L434-L436](https://github.com/pret/pokeheartgold/blob/cc6319b4efcdd98a80d9e13f38849f9e1150dacb/files/fielddata/script/scr_seq/scr_seq_0090_D35R0103.s#L434-L436)). Eso es justo el `done` de nuestro jefe `rocket-hideout` («Atenea en la guarida»).
- **Si pierdes:** `WhiteOut` y se esconden Atenea y Lance ([_0620, L439-L444](https://github.com/pret/pokeheartgold/blob/cc6319b4efcdd98a80d9e13f38849f9e1150dacb/files/fielddata/script/scr_seq/scr_seq_0090_D35R0103.s#L439-L444)). `VAR_UNK_40AC` sigue en 8, así que al volver la casilla lo dispara otra vez.

**Guarida del Dragón** ([D44R0102:358-473](https://github.com/pret/pokeheartgold/blob/cc6319b4efcdd98a80d9e13f38849f9e1150dacb/files/fielddata/script/scr_seq/scr_seq_0111_D44R0102.s#L358-L473)):

- **Antes:** escena con el rival, Lance y Débora. **No cura.**
- **Si ganas:** diálogo, se van, y pone `VAR_UNK_40FC = 2` y `VAR_UNK_4119 = 1` ([L465-L466](https://github.com/pret/pokeheartgold/blob/cc6319b4efcdd98a80d9e13f38849f9e1150dacb/files/fielddata/script/scr_seq/scr_seq_0111_D44R0102.s#L465-L466)), que abren las revanchas del rival y de Débora. No es un jefe de `bosses.ts`.
- **Si pierdes:** `WhiteOut` ([_066C, L470-L473](https://github.com/pret/pokeheartgold/blob/cc6319b4efcdd98a80d9e13f38849f9e1150dacb/files/fielddata/script/scr_seq/scr_seq_0111_D44R0102.s#L470-L473)). La variable sigue en 1 y se puede repetir.

Lo que cambia o no al ocupar el sitio:

- **Curar:** el juego solo cura tras un combate con acompañante en modo escolta, que no se usa ([encounter.c:153-155](https://github.com/pret/pokeheartgold/blob/cc6319b4efcdd98a80d9e13f38849f9e1150dacb/src/encounter.c#L153-L155)). Nadie cura alrededor de estos combates, ni a solas ni en pareja: no hay nada que imitar.
- **Perder:** no son `CAN_LOSE` (`MultiBattle` pasa siempre `a4 = 0`, [scrcmd_battle.c:124](https://github.com/pret/pokeheartgold/blob/cc6319b4efcdd98a80d9e13f38849f9e1150dacb/src/scrcmd_battle.c#L124)). Al retado lo lleva su guion al Centro, como ya supone `program.ts` ([línea 522](../../packages/engines/pokemon-hgss/src/duo-battle/program.ts#L522)). Al compañero lo lleva nuestro `blackout`. Es lo mismo que en cualquier combate de entrenador en pareja.
- **Fuerza:** a solas peleas con todo tu equipo más el acompañante (un Dragonite nv. 40, o el equipo de nv. 56-60 del rival). En pareja, tres y tres. En la guarida no importa: los rivales son de nv. 18-27. En la Guarida del Dragón, el compañero tiene que llevar Pokémon a la altura de Lance (nv. 68-75). Es la regla de equipos de #50, no algo nuevo.
- **La historia:** con el combate de la guarida, el compañero se une desde donde esté y se lleva experiencia y premio. Que su partida dé por vencida a Atenea depende del jefe `rocket-hideout` y de su `ready`, el ticket hermano de #50 («que el juego del compañero dé por ganado un combate que no ha decidido él»). El de la Guarida del Dragón no es jefe: el compañero gana experiencia y premio y nada más.

## Confirmado y deducido

**Confirmado en pret** (código descompilado o guiones):

- Solo hay dos `MultiBattle` en la historia, y ningún guion usa la escolta.
- El tipo `0x4B`, el hueco 2 para el acompañante y que su equipo sale de los datos de entrenador.
- `NOT_OURS` excluye `0x4B`, y comparar el tipo entero deja fuera la Torre (`0xCB`).
- Los guiones antes y después: sin curar, `WhiteOut` al perder, se puede repetir, y las variables que pone al ganar.
- El premio con acompañante usa la misma cuenta que con dos entrenadores, y los rivales no usan objetos ni con acompañante ni por conexión.

**Deducido, sin probar:**

- Que el intercambio del combate por conexión pisa el equipo del hueco 2 (está en ensamblador sin descompilar). Lo apoya que hoy el compañero ya llega así, a un hueco vacío.
- Qué es `unk1CC` y que está en `0x1CC`. Si no se limpia, lo peor esperable es una entrada rara del primer Pokémon del compañero (cosmético).
- Que `trainerId[2]` no se usa en el combate por conexión. Ponerlo a 0 es lo prudente.
- Que funcione igual en HeartGold y en otros idiomas: pasa como con el resto de `duo-battle`.

## Riesgos, por orden de comprobación

1. **El equipo y la ficha del hueco 2 tras convertir.** Si algo de Lance se queda (su Dragonite en vez del equipo del compañero, o su nombre o su dibujo), el combate se desincroniza o se ve mal. Se comprueba con `tools/duo-battle` y una partida en la casilla de la guarida.
2. **La entrada (`unk1CC[2]`).** Sin limpiarlo, el primer Pokémon del compañero podría salir como «ya fuera» o con otra animación.
3. **Los dos guiones con su escena.** El combate lo lanza un guion con personajes en movimiento. Hasta ahora se han probado entrenadores que te ven. Hay que mirar que el retado vuelve a la escena (Lance andando, el diálogo) tras ganar y tras perder.
4. **Las partidas.** Para la Guarida del Dragón hace falta una del final del juego. `story-scenes` sabe llevar una partida a un punto de la historia, pero estas dos escenas aún no las tiene.

## Qué falta por comprobar con la ROM

- `pnpm --filter @ss-link/tools duo-battle -- <rom> <copia.sav> --huellas`: nada nuevo, pero sirve de base.
- Una copia de la partida en B2F de la guarida con `VAR_UNK_40AC = 8`: el combate retenido (`0x4B`), unirse, ganar y perder en los dos lados, y a solas («Pelear a solas» debe dejar a Lance con su Dragonite).
- Lo mismo en la Guarida del Dragón con `VAR_UNK_40FC = 1` y una de las tres iniciales.
- Con la ROM a mano, leer `setup + 0x1CC` justo al retener, para confirmar `unk1CC`.
