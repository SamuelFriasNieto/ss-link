# How to play

Everything the app does, in detail. To install it, see the [README](../README.md#install).

The app is only in Spanish for now, so its buttons and menus appear here as you'll see them, with their meaning next to them.

Click **Abrir archivo .nds** (open .nds file) and choose your ROM. Next time, the home screen shows where you saved and your team: **Seguir jugando** (keep playing) continues from there, **Cambiar de ROM** (change ROM) picks another file of the same game, and the covers below are your other games. At the top right you can create a room or join one with a code. The app only loads ROMs chosen this way (or with `--rom`): the window can't ask to open any other path.

These are the default controls. You can change them in **Ajustes → Controles** (settings → controls), for both keyboard and controller:

| DS button | Keyboard | Controller (Xbox / PlayStation) |
|---|---|---|
| D-pad | Arrow keys | D-pad or left stick |
| A | X | Right (B / ○) |
| B | Z | Bottom (A / ✕) |
| X | S | Top (Y / △) |
| Y | A | Left (X / □) |
| L / R | Q / W | LB / RB |
| Start | Enter | Start |
| Select | Right Shift | Back |
| Touch screen | Mouse on the bottom screen | — |
| Emotes (!, ?, ♥, smile, ✖, ✔, …, Zzz) | 1 to 8 | Right stick: up is !, and the rest follow clockwise |

Any controller that Windows recognizes will work. If yours doesn't show up, press a button on it with the app window in front.

## Icons and options

Above the side column there are five icons: back to the games, save states, sound, full screen and **Opciones** (options), which holds everything else. If the speed isn't 1× or you have fixed the time of day, it's shown next to the options icon.

| Control | What it does | Shortcut |
|---|---|---|
| Estados (save states) | Saves the game exactly as it is in one of 4 slots, so you can return to it whenever you want. **Deshacer carga** (undo load) takes you back to where you were before the last load | `F1`–`F4` load slots 1–4; with left `Shift`, they save to them |
| Velocidad (speed) | From 0.5× to 5×. It holds as long as your PC keeps up; if not, it gradually drops to the highest speed your PC can sustain, says so next to the options icon, and goes back up as soon as it can | `,` lowers it and `.` raises it; on a controller, LT and RT |
| Sonido (sound) | The speaker icon mutes it. In the options you'll find the volume and **Música y efectos a 1×** (music and effects at 1×): they play at normal speed even when the game is sped up | |
| Hora (time of day) | Keeps the game in the **morning** (mañana, 8:00), **daytime** (día, 13:00), **evening** (tarde, 18:00) or **night** (noche, 22:00), or follows your PC's clock. It changes the time, not the date, and the minutes keep running | |
| Ajustes (settings) | **Partida** (game): difficulty, level matching, experience for the rest of the team (see below) and what you see of your opponent. **Aspecto** (appearance): seven themes, light and dark, and what the column shows. **Vídeo** (video): the resolution (2× or 3× draws the map and everything else in 3D with much sharper edges; text, menus and characters keep their pixels; it applies the next time you open a game and needs a graphics card with OpenGL 4.3), the image filter (**Píxeles** leaves the picture as it is, **Suave** blurs it slightly, **xBRZ** redraws the edges and **LCD** imitates the console's screen grid) and widescreen (16:10 or 16:9), which shows more of the world on both sides of the top screen while on the map; battles and menus stay in 4:3. **Controles** (controls): which key and which controller button does each DS button and each shortcut; click a box and then press the key or button, and `Esc` cancels. **Diagnóstico** (diagnostics): how the app is doing, with a button to copy it if you need to report a problem | `Esc` closes it |
| Pantalla completa (full screen) | Only the game screens | `Esc` to exit |
| Pantallas (screens) | How much space the game takes and how much of it goes to the top screen; stacked or side by side, with the top or the touch screen larger; and swapping them | `E` (R3 on a controller) swaps them |
| Columna (column) | **Ocultar la columna** (hide the column) removes what's on the right (where you are and the room), and the game takes its place. The icons stay, arranged vertically, and the first one brings the column back. Questions from your partner still appear | |

Everything is remembered for next time. With sound at 1×, when the game waits for a tune to finish, that wait isn't sped up.

In the options, next to the name of the game, you can see when you last saved.

The save you make inside the game is written to `%APPDATA%\ss-link\saves\` every few seconds, when you load another ROM and when you close the window, and only if it has changed. Before the first write of each session, the app copies the existing save to `<game>.sav.bak` (just one copy: the next session that saves replaces it). If something goes wrong, this is how to recover it:

1. Close the app.
2. In `%APPDATA%\ss-link\saves\`, set `<game>.sav` aside (move it to another folder or rename it). Careful: File Explorer hides extensions by default, so `<game>.sav.bak` appears as `<game>.sav`; check the *Type* column or turn on *View → Show → File name extensions*.
3. Rename `<game>.sav.bak` to `<game>.sav`.

**Save states don't replace saving inside the game.** They are a snapshot of the moment, one per slot and per ROM, stored in `%APPDATA%\ss-link\states\` (about 18 MB each). Saving to a slot in use replaces it without asking, and *Deshacer carga* only remembers the last load, until you close the app or change ROMs.

Loading a state doesn't touch your save: if you load one and close the app, the last thing you saved inside the game is still there. If you save inside the game after loading, that becomes your save, as on a console, and the previous one is kept in `<game>.sav.estado.bak` (only the latest). You recover it the same way as the `.sav.bak`.

## Experience for the rest of the team

In HeartGold, SoulSilver, Platinum, Diamond, Pearl or the Spanish Black and White, **Ajustes → Partida** (settings → game) lets you choose how much experience goes to the Pokémon that don't battle: from 50 to 100% of what each one that does battle earns, and those lose nothing. It's off by default, applies to all your saves and can be changed in the middle of a battle.

- The game does the rest: the message for each one, levels, moves and evolutions.
- Effort values are given in full. Eggs, fainted Pokémon and those at level 100 earn nothing.
- In Black and White, the game then adjusts each one's share to its level, as it does with the Exp. Share item: a low-level Pokémon may earn more than the one that battles.
- While this is on, the Exp. Share item has no extra effect.
- In battles with a partner, each player uses their own setting, and the Pokémon that don't take part in the battle earn experience too.

## Playing with a friend (rooms)

On the home screen, click **Crear sala** (create room), type your name and create it: you get a 6-character code (for example `K7QX2M`) to give to your friend. They click **Tengo un código** (I have a code), type it and click **Unirse** (join). With a game open, you'll find the same thing in the column, under **Sala** (room). The room doesn't depend on the game: you can join before loading a ROM, and you stay in it if you switch games. The app remembers your name and the last code, so going back to your room is just clicking **Unirse**. A room holds 8 players, and anyone with the code can join. Click the code to copy it.

Each person is listed once, you first, with where they are and a miniature of their team. Click a friend to open their full team below, with **Retar** (challenge), **Seguir** (follow: a label and an arrow over the game tell you where they are) and **Emparejar** (become partners). Click yourself to see your own team; next to it is **Curar** (heal). The chat is below.

**Where you are.** The top of the column tells you which place you are in, which wild Pokémon appear, at what level and how often, which ones you've caught (full Poké Ball) or only seen (empty Poké Ball), and which item is closest. Click a Pokémon to open the rest below: what it can hold, which effort values it gives and which moves it learns. During a battle, your opponent is shown instead.

**Finding a wild Pokémon.** The box at the top of the column searches every map in the game at once: type a Pokémon or an item and you'll see where to find it, how, at what time of day, at what level and how likely it is. It doesn't cover headbutt trees, or the Safari Zone and the mass outbreaks in HeartGold and SoulSilver.

**Items on the map.** The two closest are always shown, with how many steps away they are and in which direction. «Todos los objetos» (all items) shows what you can get where you are: on the ground, hidden and given to you, with the direction and the number of steps in a straight line, and what you already have crossed out. Hidden items appear as «???» to avoid spoilers; «Nombrar ocultos» (name hidden items) tells you what they are. Shops aren't included, nor are a few gifts that the game records in another way.

**What it will learn.** Click yourself in the room to see your team: when you click a Pokémon, its card stays open and shows the moves it has yet to learn by level, with their type, category, power, accuracy, PP and description, taken from your ROM. A button shows the earlier ones too, and «Datos» (details) has the usual information. Close it with the ✕, with Escape or by clicking outside. It also works with:

- an opposing trainer's team (except the ones still shown as «?»);
- your friends' teams, where a note tells you if they are playing a different game;
- a wild Pokémon in battle, under «Movimientos que aprende» (moves it learns);
- the wild Pokémon of the place you're in: click a species to see the whole list, with the moves it learns from its level onwards highlighted.

If you hide your opponent's level or moves in the settings, the list doesn't appear.

**Constant Repel.** Under «Repelente» (Repel), in the column, choose which wild Pokémon stay away as you walk: with «Débiles» (weak), those at a lower level than the first Pokémon in your team, like the Repel item; with «Todos» (all), every one of them. It's highlighted while it's on. It starts turned off every time you open a game, and it only affects you. In Black and White, «Débiles» doesn't stop the Pokémon in rustling grass, just like the item; «Todos» does. In the other games, while it's on, you don't join your partner's wild battles.

**Pokémon Platinum.** What works for now:

- «Tu equipo» (your team), «Rival en combate» (opponent in battle), «Salvajes» (wild Pokémon, with today's mass outbreak, the Poké Radar and the daily Pokémon) and «Objetos» (items).
- Experience for the rest of the team and the level cap.
- The room, the chat, and your friends' teams and locations, even if they play HeartGold or SoulSilver (with Black and White, only the chat).
- You also see other Platinum players on the map, and you can talk to them with A and challenge them to a battle, even if their game is in another language (not in the Underground).
- With another Platinum player you can play the story as partners: Gym Leaders, your rival, the Team Galactic bosses and regular trainers. You can also battle trainers together, and the Pokémon League: if you both talk to the same member, you fight together and it counts in both saves.
- You can choose the difficulty and the level of your opponents, with a partner or alone.
- Wild battles with a partner: if your partner is nearby when a wild Pokémon appears in the grass or on the water, they join automatically and you fight two, which you can catch. While using the Poké Radar, with a Repel active or in the Great Marsh, each of you stays on your own.

**Pokémon Diamond and Pearl.** They are the same game with different wild Pokémon, and you can play one or the other in the same room. What works for now:

- «Tu equipo», «Rival en combate», «Salvajes» (with today's mass outbreak, the Poké Radar and the daily Pokémon) and «Objetos», as above.
- Sound at its own pace, experience for the rest of the team and the level cap.
- The room, the chat, and your friends' teams and locations, whichever of the games above they play (with Black and White, only the chat).
- You also see Diamond, Pearl and Platinum players on the map, and you can talk to them with A.
- With a Diamond or Pearl player you can play the story as partners, including trainer battles and the Pokémon League; with a Platinum player you can't.
- You can choose the difficulty and the level of your opponents, with a partner or alone. Gym Leaders, the Elite Four and Cynthia don't get extra Pokémon at any difficulty, because in these games they only have one team; their levels are still adjusted.
- Wild battles with a partner, as in Platinum.
- You can challenge Diamond or Pearl players to a battle (not in the Underground), but not Platinum players.

**Pokémon Black and White.** For now, in the Spanish versions, you can play with the room, the chat, your team and the teams of friends who also play Black or White, save states, speed, music at its own pace, widescreen, instant text, trainer battles with a partner, experience for the rest of the team, the level cap (with all eight badges, up to Ghetsis's level), healing, the constant Repel and the console clock. Black and White players see each other on the map, with emotes and the follow arrow, and can talk to each other with A (battles against each other aren't done yet). They can also play the story as partners and battle trainers together, the Pokémon League included (see below), and fight wild Pokémon together: if your partner is nearby when one appears, they join automatically and you fight two. Either of you can catch one, and catching it ends the battle for both. In dark grass, with a Repel active, or with roaming, mass outbreak and story Pokémon, each of you stays on your own. You can choose the difficulty and the level of your opponents, with a partner or alone; Gym Leaders, Ghetsis, Alder and Cynthia don't get extra Pokémon at any difficulty, because they only have one team. In a battle you see the wild Pokémon's card or, if you turn it on in **Ajustes → Partida**, the Trainer's team; not in battles against other people or in the Battle Subway. A Pokémon's card also shows the moves it learns by level. The side column shows the wild Pokémon of the place you're in, for the season you're playing in and with today's mass outbreak, and its items, with the ones you already have crossed out; the search covers the whole game. The rest isn't done yet, and the side panel says so. You can share a room with friends who play the other games, but only to chat: from each other you just see the name, the game and a note saying so.

**Friends on the map.** In HeartGold, SoulSilver, Platinum, Diamond or Pearl, in any language the app recognizes, and in the Spanish Black and White, the other players in the room who are in your region walk around in your game like any other character. In HeartGold and SoulSilver their Pokémon follows them, Shiny ones included. You see them if they are on your map or, outdoors, up to 20 tiles away. You can walk through them. Everyone in the room is always visible: the only way into a room is with its code.

- While you are in a menu, a conversation or a battle, they disappear and then come back. That way they never end up in your save. In Black and White they stay with menus and conversations open, and they don't end up in your save either.
- Someone using Surf is seen on the water, riding their Pokémon. Someone using Fly isn't seen while flying: they appear where they land. On a bike, surfing or wherever the game doesn't let the Pokémon out, you see them without it.
- **Emotes:** keys 1 to 8 or the controller's right stick. A bubble appears over your character for 2 seconds, and others see it if you are in view.
- **Follow** (Seguir): in the room, when you click a friend. A label at the top of the game tells you where they are («Ana · 11 casillas», 11 tiles away; «en otro mapa», on another map; «juega a…», playing another game), with an arrow in their color: over their head if you can see them, or at the edge of the screen, pointing towards them. You can follow several people at once.

**Playing the story as partners.** In the room, click a friend and then **Emparejar** (become partners). They must be playing HeartGold or SoulSilver if you are playing one of those two, Platinum if you are playing Platinum, Diamond or Pearl if you are playing one of those two, or Black or White if you are playing one of those two. If they accept, you are partners in those two saves. When one of you beats a Gym Leader, the other's save receives the badge, the TM and what happens next in the story, even if they aren't connected at that moment (as long as the winner has saved). It also works with your rival, Team Rocket, the Kimono Girls and Red (in Platinum, Diamond and Pearl, your rival and Team Galactic; and in Platinum, Volkner and Flint in the Battle Zone; in Black and White, Cheren, Bianca and N, but not Team Plasma's Grunts): once one of you has won, the other doesn't have to fight that battle if they aren't already standing in front of it.

- It arrives when your character is free on the map, and the panel tells you. **Save inside the game to keep it.** If you quit without saving, you only receive again what your partner has saved: if neither of you saves, you both go back to that point.
- It never takes away anything you already have, but once saved it can't be undone.
- The partnership is remembered on this PC, for that save. **Deshacer pareja** (end partnership) stops sharing; you keep what you already have.
- If you are behind, some victories wait until you reach that point in the story, so you don't skip anything you need, such as Surf.
- The Elite Four and the Champion aren't shared: each of you wins your own League. In Platinum, neither is what happens at the top of Mt. Coronet and in the Distortion World. In Diamond and Pearl, the victory over Cyrus at the top is shared, but each of you faces Dialga or Palkia in your own save. In Black and White, neither are the first battles at home or anything from the League onwards.
- Trainers that one of you beats on routes and in Gyms stop challenging the other.

In Platinum, when you receive the victory over Maylene, Crasher Wake or Byron, the story continues at the door of their Gym: the panel tells you which one to enter and leave again. The same happens with Cyrus in Celestic Town, at the ruins; you receive Surf (HM03) right away. In Diamond and Pearl it happens with Maylene, Fantina and Byron, and in Black and White with the Gyms in Striaton, Nacrene, Mistralton, Icirrus and Opelucid City.

**Battles with your partner.** When your partner is in the room and a trainer challenges one of you, the other sees **¿Te unes?** (will you join?), wherever they are. If they accept, you fight a double battle together: each with your first three Pokémon able to battle, and each controlling only your own. The one who was challenged waits on their map for up to a minute, and can click **Pelear a solas** (fight alone).

- If you win, you both get the experience, the prize money and the defeated trainer. If you lose, you both go back to the Pokémon Center. Afterwards, each of you continues where you were.
- If a Pokémon wants to learn a move and already knows four, the app asks you which one to forget. Evolutions happen as usual.
- A trainer with a single Pokémon sends out another similar one, so there is one on each side.
- **Unirme siempre sin preguntar** (always join without asking) is remembered with the partnership. You turn it off with **Preguntarme antes** (ask me first), below it.
- In Black and White you each bring your whole team, a trainer on their own sends out two at a time from the same team, and experience is given out when the battle ends instead of after each Pokémon.
- In Black and White, if either of you leaves halfway, you both go back to just before the battle, and the one who was challenged fights it alone.
- In Black and White, you can take on the Elite Four in any order: whoever arrives first waits for the other. N and Ghetsis, at the end of your first League, and Alder afterwards also count in both saves if you both stand before them.
- In Black and White, when Cheren would fight at your side, your partner takes his place. Triple and rotation battles, and the first two at home, are the game's usual ones.
- If the connection drops for less than 20 seconds, just wait. If the player who joined leaves, the game chooses for their Pokémon until the end. If the player who was challenged leaves, the other returns to their map as they were.
- You can't join the first battle against the rival, battles the game lets you lose, or battles where a story character already fights at your side, such as Lance.
- In Platinum, Diamond and Pearl, while a story character is walking with you (as in Eterna Forest), your battles are the game's usual ones, and you can't join your partner's either: the panel tells you.

## BIOS

melonDS DS starts without real BIOS files (it uses free replacements). If a game doesn't work, copy your own `bios7.bin`, `bios9.bin` and `firmware.bin` to `%APPDATA%\ss-link\system\`.
