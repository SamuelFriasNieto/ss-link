# How to play with ss-link

ss-link opens your own Pokémon game on your PC and connects it with your friends' over the internet. Everyone plays their own save. You see each other walking around on the map, you can play the story together, and you can battle side by side or against each other.

This guide starts from zero. If you only want to get going, read as far as [Play with a friend](#play-with-a-friend) and come back when you need the rest.

## Before you start

You need:

- A PC with 64-bit Windows 10 or 11.
- Your own ROM: a file with a copy of your game cartridge. ss-link doesn't include any games, and we won't tell you where to get one. [Check that your game and its language work](games.md).
- For Pokémon X and Y, a bit more: see [what they need](games.md#pokémon-x-and-y).

A controller is optional. If you want to play with friends, each of them needs the app and their own ROM too.

## Install

1. Download [ss-link-Setup.exe](https://github.com/SamuelFriasNieto/ss-link/releases/latest/download/ss-link-Setup.exe) and open it.
2. Windows warns you that it doesn't know the publisher, because the app isn't digitally signed yet. Click **More info** and then **Run anyway**.
3. The app installs and opens by itself. You'll also find it on the desktop and in the Start menu.

The app is in English, Spanish, Brazilian Portuguese or French, whichever your Windows uses. You can change it in **Settings → Appearance**. Your game stays in its own language.

### If Windows blocks it

If you don't get the **Run anyway** option, you have *Smart App Control* turned on (Windows Security → App & browser control). It doesn't allow unsigned apps. Before turning it off, read what Windows says on that screen: on some versions you can't turn it back on without reinstalling the system.

### New versions and uninstalling

New versions download by themselves. When one is ready, the app tells you, and uses it the next time you open it or right away with **Restart now**. Save inside the game first: anything not saved there is lost, just like turning off the console.

To uninstall it, go to Settings → Apps in Windows. Your saves are kept in `%APPDATA%\ss-link\`. Some app files may be left in `%LOCALAPPDATA%\sslink\`: you can delete that folder, because there are no saves in it.

## Open your game

Click **Open a ROM** and choose your file: `.nds` for the DS games, `.3ds` or `.cci` for Pokémon X and Y, and `.gba` for Pokémon Emerald, which [isn't in the installed app yet](#pokémon-emerald). If you have it in a `.zip`, extract it first.

The game starts, and you play it as on the console. These are the main buttons, with the letters of a QWERTY keyboard; [the rest are below](#controls):

| Button | Keyboard | Controller (Xbox / PlayStation) |
|---|---|---|
| Move | Arrow keys | D-pad or left stick |
| A | `X` | Right (B / ○) |
| B | `Z` | Bottom (A / ✕) |
| X | `S` | Top (Y / △) |
| Start | `Enter` | Start |
| Touch screen | Mouse | — |

**Save inside the game, from its own menu, before you close the app.** That is your save, as on the console.

Next time, the home screen shows your game, where you saved and your team. Click **Keep playing** to continue. The covers below are your other games, and **Change ROM** picks another file of the same game. Each ROM keeps its own save.

If the app says that your version hasn't been tested, you can play anyway: [this is what it means](games.md#what-the-app-tells-you-about-your-rom).

## Play with a friend

A **room** is where you meet. It holds 8 players.

1. One of you clicks **Create room**, types a name and gets a 6-character code, such as `K7QX2M`. Click the code to copy it, and send it to your friends.
2. The others click **I have a code**, type it and click **Join**.
3. Everyone opens their game. That's it: you're connected.

You can join a room before or after opening a game, and you stay in it if you change games. The app remembers your name and the last code, so next time you only have to click **Join**. Anyone with the code can come in, so only give it to people you want there.

In the column to the right of the game you'll see each person, with where they are and their team in small. Under a friend you can partner up with, **Partner up** lets you [play the story and battle together](#play-the-story-together). Click a person (the arrow shows who can be opened) to see their whole team and, for a friend, these buttons:

- **Follow**: an arrow over the game takes you to them.
- **Challenge**: you [battle against each other](#battle-against-a-friend).
- **Trade**: you [trade a Pokémon](#trade-pokémon) (HeartGold, SoulSilver, Platinum, Diamond, Pearl, Black, White, X and Y).

The chat is below. It works whatever game each of you is playing.

### Which games can meet

| If you play… | On the map, you see friends who play… | You can partner up and battle with… |
|---|---|---|
| HeartGold or SoulSilver | HeartGold or SoulSilver | HeartGold or SoulSilver |
| Platinum | Platinum, Diamond or Pearl | Platinum |
| Diamond or Pearl | Diamond, Pearl or Platinum | Diamond or Pearl |
| Black or White | Black or White | Black or White |
| X or Y | X or Y | X or Y |
| Emerald | Emerald | Emerald |

Your games can be in different languages. HeartGold, SoulSilver, Platinum, Diamond and Pearl players also see each other's team and location, even if they can't meet on the map. With any other mix, you share the room and the chat.

### See each other on the map

When a friend is on your map, they walk around in your game like any other character. Outdoors, you see them up to 20 tiles away. You can walk through them.

- **Talk to them** with A to open a menu where you can challenge them or trade.
- **Send an emote** with keys `1` to `8` or the right stick of the controller: a bubble appears over your character for 2 seconds.
- **Follow** them to always know where they are. A label tells you how far away they are, with an arrow in their color. You can follow several people at once.

While you're in a menu, a conversation or a battle, friends may disappear for a moment. That's on purpose: it keeps them out of your save.

## Play the story together

Click **Partner up** under your friend's name in the room. With five or more people in the room, click the friend first. The app tells you both what is shared before you start (if you turn that notice off when asking, you can bring it back in **Settings → Game**). If they accept, you are partners in those two saves, and the app remembers it for next time.

You don't need this to see each other on the map: being in the same room is enough.

From then on:

- **What one wins counts for both.** If your partner beats a Gym Leader, you get the Badge, the TM and what happens next in the story, even if you weren't connected.
- **You battle together.** When a Trainer challenges one of you, the other can join.
- **Trainers aren't repeated.** The ones your partner beats on routes and in Gyms stop challenging you.

It also works with your rival and the villains of each game. The [notes on each game](#whats-different-in-each-game) say what isn't shared.

What you should know:

- Your partner's victories arrive when your character is free on the map, and the app tells you. **Save inside the game to keep them.**
- If you weren't in the room together, you only receive what your partner had saved.
- It never takes away anything you already have. Once you save, what you received can't be undone.
- If you're further behind, some victories wait until you reach that point in the story. That way you don't miss anything you need, such as Surf.
- Sometimes you have to go into a place and come back out for the story to continue. The app tells you which one.
- **End partnership** stops the sharing. You keep what you already have.

### Battles with your partner

When a Trainer challenges one of you, the other sees **Do you want to join?**, wherever they are. If they click **Join**, it's a double battle: you each bring your first three Pokémon able to battle, and you each control your own.

- The one who was challenged waits for up to a minute. **Fight alone** starts without waiting.
- If you win, you both get the experience and the prize money. If you lose, you both go back to the Pokémon Center.
- If a Pokémon wants to learn a fifth move, the app asks you which one to forget.
- A Trainer with a single Pokémon sends out another similar one, so there's one for each of you.
- With **Always join without asking**, the app stops asking. To go back, click **Ask me first** in the room.

You can't join the first battle against the rival, the ones the game lets you lose, or the ones where a character from the story already fights at your side.

If the connection drops, wait: you have 20 seconds to come back. If the one who joined leaves, the game chooses for their Pokémon until the end. If the one who was challenged leaves, the battle doesn't count for the other.

### Wild Pokémon together

If your partner is within 8 tiles of you when a wild Pokémon appears, they join automatically and you fight two. You can catch them. Turn it off with **Join my partner's wild battles**, in the room.

You fight alone if you have a Repel on, and with special Pokémon, such as roaming ones.

### The Pokémon League together

Each of you wins your own League, but you can fight it side by side. If you both talk to the same member of the Elite Four, you battle together and it counts in both saves. The app tells you when your partner is waiting for you.

## Battle against a friend

Click a friend in the room and then **Challenge**, or talk to them on the map with A. You choose a single or a double battle, whether it gives Exp. Points, and whether you bet money.

You can't battle in the Underground of Diamond, Pearl and Platinum.

## Trade Pokémon

HeartGold, SoulSilver, Platinum, Diamond and Pearl can trade with each other, Black and White with each other, and so can X and Y, in any language. Click a friend in the room and then **Trade**, or talk to them on the map with A. Each of you chooses a Pokémon from your party, and you see the other's before saying yes. When you've both clicked **Accept trade**, you watch the game's own trade scene, and Pokémon that evolve when traded do, even Karrablast and Shelmet when you trade one for the other.

- **The game saves by itself**, before and after the scene, so a trade can't be undone. The first save takes a few seconds with the map still: don't close the app.
- You can't trade your last Pokémon able to battle, one holding Mail or the Spiky-eared Pichu.
- Each game only takes what it knows. For example, Diamond and Pearl don't have the Griseous Orb or the new forms of Rotom, Giratina and Shaymin, and only HeartGold and SoulSilver have Apricorns.
- You can't trade in the Underground.
- In Black and White, you can't trade if you started a new game and the cartridge still has another save: the game won't save over it.
- In X and Y, you can't trade in the streets of Lumiose City, where saving can break your save: go inside a building first.
- Save states are locked while the trade lasts.

It isn't available in Omega Ruby, Alpha Sapphire or Emerald yet.

## What the app tells you while you play

The column to the right of the game reads your game and helps you without leaving it:

- **Where you are**, with the wild Pokémon that appear there, at what level and how often. A full Poké Ball means you've caught it; an empty one, that you've only seen it. Click a Pokémon to see what it may hold, which EVs it gives and which moves it learns.
- **Search**: type a Pokémon or an item in the box at the top, and it tells you where to find it in the whole game.
- **Also show** (Emerald): what's hidden at first so as not to spoil it. You choose what you want to see, or **Everything**: the exact tiles where Feebas bites in your save, the roaming Latias and Latios, the Pokémon that needed a Nintendo event, and those in the Battle Pyramid and the Battle Pike. The search follows your choice too.
- **Items**: the two closest ones, with how many steps away they are and in which direction. **All items** shows everything on the map and crosses out what you already have. Hidden ones appear as «???» so as not to spoil them; **Name hidden items** tells you what they are. Emerald also has the berries on the trees, only in the full list.
- **Your team**: click your own name in the room. Click a Pokémon to see its stats and the moves it has yet to learn.
- **Your opponent**, during a battle. You choose what it shows in **Settings → Game**: you can hide whatever you want to find out for yourself.

The search doesn't include everything: headbutt trees, the Safari Zone, some swarms, roaming Pokémon (except in Emerald), gifts and evolutions are missing. Neither do the items: shops and a few gifts aren't listed.

If you don't want the column, **Options → Hide the column** gives its space to the game. In **Settings → Appearance** you can remove only some of its parts.

With Discord open on the same computer, your profile shows that you're playing SS Link, which game and for how long, but never your room. You can turn it off in **Settings → Appearance**.

## Make the game easier, harder or faster

None of this is on when you start. You can change it at any time in **Settings → Game**, unless we say otherwise.

- **Difficulty**: bosses bring more Pokémon. With **Hard**, up to two more; with **Harder**, as many as they can. Some bosses always keep their team: see [each game](#whats-different-in-each-game).
- **Match levels**: your opponents' levels go up to match your team's. They never go down.
- **Exp. Points for the rest of the team**: Pokémon that don't battle earn between 50 and 100% of what the others do. The ones that battle don't lose anything.
- **Level cap**: your Pokémon stop gaining Exp. Points when they reach the level of the next Gym Leader. You can move it up or down with **Offset**.
- **Rematches with beaten Trainers**: talk to a Trainer or a Gym Leader you've already beaten and you can battle them again, with their usual team. Rivals and the Elite Four don't offer it. In Emerald, Omega Ruby and Alpha Sapphire, if a Trainer is waiting for a rematch on your PokéNav, you get that one first, with the team the game gives them.
- **Instant text**: messages appear all at once.
- **Repel**, in the column: **Weak** keeps away wild Pokémon with a lower level than the first one in your team, and **All** keeps away every one of them as you walk. It turns off when you close the game.
- **Heal**, next to your team in the room: it leaves your team as if you'd been to a Pokémon Center. It works on the map, not in battles.

With a partner, you share the difficulty and the levels. Everything else is only yours.

## Controls

These are the default ones, with the letters of a QWERTY keyboard. On any other, **Settings → Controls** tells you which keys they are. You can also change them there: click a box and then press the key or the button.

| Button | Keyboard | Controller (Xbox / PlayStation) |
|---|---|---|
| D-pad | Arrow keys | D-pad or left stick |
| A | `X` | Right (B / ○) |
| B | `Z` | Bottom (A / ✕) |
| X | `S` | Top (Y / △) |
| Y | `A` | Left (X / □) |
| L / R | `Q` / `W` | LB / RB |
| Start | `Enter` | Start |
| Select | Right `Shift` | Back |
| Touch screen | Mouse on the bottom screen | — |
| Circle Pad (X and Y) | `I` `J` `K` `L` | Left stick |
| Emotes | `1` to `8` | Right stick |
| Slower / faster | `,` / `.` | LT / RT |
| Swap screens | `E` | R3 |

The letters on the controller follow the position they have on the console, so A is on the right. Any controller that Windows recognizes will work. If yours doesn't appear, press one of its buttons with the app in front.

## Speed, sound and picture

The icons above the column are, in order: back to the games, save states, sound, full screen and **Options**.

- **Speed**: from 0.5× to 5×. If your PC can't keep up, the app goes down to the highest speed it can hold.
- **Music and effects at 1×**: they sound normal even when you speed up the game.
- **Time in the game**: leave it on your PC's clock, or fix it in the morning, day, evening or night.
- **Size** and **Layout**: how much space the screens take, and whether they go stacked or side by side.
- **Full screen**: only the game. `Esc` to exit.

In **Settings → Video** you'll also find:

- **Resolution**: 2× or 3× makes everything in 3D much sharper. It needs a graphics card with OpenGL 4.3, or the one X and Y already ask for. It applies the next time you open a game.
- **Image filter**: how the picture is enlarged. **Pixels** leaves it as it is.
- **Widescreen**: on the map, the top screen shows more of the world on both sides. Battles and menus stay as they were. X and Y don't need it.

In Emerald, resolution and widescreen aren't available.

## Your saves

There are two ways to save, and they aren't the same:

- **Saving inside the game**, from its menu. This is your real save. The app writes it to disk within a few seconds, and when you close the window.
- **Save states**: a snapshot of the exact moment. There are 4 slots for each ROM. `F1` to `F4` load them, and left `Shift` with `F1` to `F4` saves them. Saving to a slot in use replaces it without asking. **Undo load** takes you back to where you were before the last load.

Save states don't replace saving inside the game. Loading one doesn't touch your save, but if you save inside the game afterwards, that becomes your save.

### Recover an earlier save

The same menu has **Export save file**, to keep a copy of your save or take it to another emulator, and **Import save file**, to continue one from somewhere else. It accepts `.sav` files, DeSmuME's `.dsv` and the 3DS `main` file. The app checks that it belongs to the game, asks you, and opens the game again with it. Your previous save is always kept, one copy per import, ending in `.sav.antes-de-importar-<date>.bak`: to go back to it, import that copy.

Your saves are in `%APPDATA%\ss-link\saves\`. The first time you save in each session, the app keeps a copy of the previous one, ending in `.sav.bak`. If you save after loading a save state, the one you had is kept too, ending in `.sav.estado.bak`. There's only one of each.

To go back to that copy:

1. Close the app.
2. In that folder, move the file ending in `.sav` somewhere else.
3. Rename the copy so that it ends in `.sav`, without the `.bak` or `.estado.bak`.

Windows hides the ends of file names. To see them, turn on **View → Show → File name extensions** in File Explorer.

## What's different in each game

### HeartGold and SoulSilver

- Your friends' Pokémon follow them on the map, Shiny ones included.
- Team Rocket, the Kimono Girls and Red are shared with your partner too. The Elite Four and the Champion aren't.

### Platinum, Diamond and Pearl

- You also see today's swarm, the Poké Radar Pokémon and the Pokémon of the day.
- While a character from the story is walking with you, as in Eterna Forest, there are no battles with your partner.
- With the Poké Radar and in the Great Marsh, you each fight your own wild Pokémon.
- After some victories you have to go into a Gym and come back out: Maylene's and Byron's, and also Crasher Wake's in Platinum and Fantina's in Diamond and Pearl. In Platinum, after Cyrus in Celestic Town, it's the ruins.
- In Platinum, what happens at the top of Mt. Coronet and in the Distortion World isn't shared. In Diamond and Pearl, beating Cyrus there is, but you each face Dialga or Palkia in your own save.
- In Diamond and Pearl, difficulty doesn't give extra Pokémon to Gym Leaders, the Elite Four or Cynthia.

### Black and White

- In battles with your partner, you each bring your whole team, and experience is given out at the end.
- The Pokémon League: you can go in any order, and whoever arrives first waits for the other. N, Ghetsis and Alder also count in both saves if you face them together.
- When Cheren would fight at your side, your partner takes his place. Triple and rotation battles are the game's usual ones.
- If one of you leaves a battle halfway, you both go back to just before it.
- With wild Pokémon, catching one ends the battle for both. In dark grass and with swarms, you each fight your own.
- Cheren, Bianca and N are shared, but not Team Plasma's Grunts, the first battles at home or anything from the League onwards.
- After winning the Gyms in Striaton, Nacrene, Mistralton, Icirrus or Opelucid City, the other has to go in and come back out.
- Exp. Points for the rest of the team are adjusted to each Pokémon's level, as the Exp. Share does. A low-level one may earn more than the one that battles.
- Difficulty doesn't give extra Pokémon to Gym Leaders, Ghetsis, Alder or Cynthia.
- **Weak** doesn't keep away Pokémon in rustling grass. **All** does.

<a id="pokemon-x-and-y"></a>

### Pokémon X and Y

They are the first 3DS games. Everything in this guide works in them.

What's different:

- With wild Pokémon, you can only throw a Ball when one is left, and catching it ends the battle for both. In hordes, with the ones that ambush you and in the Friend Safari, you each fight your own.
- You see your friends in the clothes, hairstyle and skin tone they're wearing. They take a couple of seconds to appear, while the game loads their clothes. When there are many of you in one place and the game runs out of memory, some look like the game's default boy or girl instead.
- Your friends are always on foot, even when they ride a bike, skates or a Pokémon.
- In battles with your partner, you each bring your whole team, and you can each Mega Evolve one Pokémon. If one of you leaves halfway, you both go back to just before the battle.
- When a character would fight at your side, your partner takes their place. Triple, rotation and Sky Battles are the game's usual ones.
- When you battle against each other with Exp. Points, both of you keep what you earned, even if you lose or someone leaves halfway.
- Korrina doesn't offer a rematch: once you beat her, she leaves her Gym for good.
- Not shared: Korrina at the top of the Tower of Mastery, the last battle with Lysandre, or anything from the League onwards.
- After Clemont you have to go into Prism Tower and come back out, and after the Gyms in Laverre, Anistar and Snowbelle City, into the Gym.
- Difficulty gives extra Pokémon to your rival, your friends, Team Flare's admins, Lysandre, Korrina, Ramos and Clemont. The rest keep their team.
- **Weak** doesn't stop the Pokémon that jump out of bushes, shadows or ceilings. **All** does.
- The first time you see each place, the game may slow down for a moment.

**Save indoors in Lumiose City.** The original game has a bug: if you save on some of the city's streets, it may freeze when you continue. If it happens to you, ss-link notices it after about 10 seconds and offers to **Recover save**: you continue inside a building on the same street, with everything else as it was. Your original save is kept next to it, ending in `.sav.reparada.bak`.

### Pokémon Emerald

**It isn't in the installed app yet**: for now, only in the development version.

It's the first Game Boy Advance game, and it has just arrived. What works:

- Playing and saving, with save states, speed, controller and image filters.
- Your team, with its stats and the moves it has yet to learn.
- Wild Pokémon and the search, with mass outbreaks and Feebas. Some things are hidden until you ask for them in **Also show**.
- Instant text, on the map and in battles.
- Healing your team from the room, and Repel. In the Battle Pyramid and the Battle Pike, **Weak** does nothing: the game's own Repels don't work there either.
- Items on the map: on the ground, hidden, the ones people give you, and the berries on the trees.
- Playing the story together: Gym Leaders, your rival, Wally, Team Aqua, Team Magma and the Trainers along the way. Everyone wins their own Pokémon League, but you can fight it side by side. The optional battle against your rival in Rustboro City, the family that battles you in a row on Route 111 and the Trainers in the Seashore House aren't shared either.
- Battling Trainers with your partner, with the game in Spanish or English on either side. You each bring your first three Pokémon able to battle. If one of you leaves halfway, you both go back to just before the battle.
- Wild Pokémon with your partner, on grass, in caves and on the water. Your Poké Ball goes to the one in front of you, or to the other one if it has fainted, and a catch ends the battle for both of you. From the Bag you can only use Poké Balls. You fight alone in the Safari Zone, in the Battle Pyramid and the Battle Pike, and against legendary, roaming and mass outbreak Pokémon.
- Battling against a friend, in single or double battles. Running away counts as giving up.
- In the battle next to Steven at the Mossdeep Space Center, your partner takes his place. You each fight with three, so choose yours as usual.
- Difficulty, matching levels, Exp. Points for the rest of the team and the level cap. The Gym Leaders, your rival, Wally, Shelly, Maxie and Tabitha get extra Pokémon. The rest keep their team.
- Rematches with beaten Trainers and Gym Leaders. Wattson leaves his Gym for a while during the story: until he's back, he can't be battled again.
- Your opponent, during a battle. In the Battle Frontier it shows the team but not the Trainer's name.
- Rooms: the chat, and with your friends who play Emerald, their team, and you see each other on the map, with emotes and the arrow to follow someone, and you can talk to them with A. On a bike, friends always ride the Mach Bike.

What's still missing: trading.

What's different:

- It only works in Spanish and English. In other languages you can play and save, but the app doesn't show anything about your game.
- The game counts from the time you set on the clock in your room. If it wasn't the real one, **Time in the game** won't match.

## If something goes wrong

- **The app doesn't accept my ROM.** Look at [which games work](games.md) and [what file you need](games.md#which-rom-you-need).
- **It says that my version hasn't been tested.** You can play. If something doesn't work, [tell us](#tell-us-about-it).
- **I don't see my friend on the map.** Check that your games [can meet](#which-games-can-meet), that you've both left the title screen, and that you're in the same place.
- **I can't join the room.** Check the code. If the app says it's too old, close it and open it again to update it.
- **The game is slow.** Lower the speed, and the resolution in **Settings → Video**.
- **My controller doesn't work.** Press one of its buttons with the app in front, and look at **Settings → Controls**.
- **A DS game doesn't start.** The app doesn't need the console's BIOS, but if you have yours, try copying `bios7.bin`, `bios9.bin` and `firmware.bin` to `%APPDATA%\ss-link\system\`.
- **I've lost progress.** Look at [how to recover an earlier save](#recover-an-earlier-save).

### Tell us about it

Tell us on [Discord](https://ss-link-app.vercel.app/discord) or with [a GitHub form](https://github.com/SamuelFriasNieto/ss-link/issues/new/choose). Include what **Settings → Diagnostics → Copy** gives you: it says which game and version you have, and nothing personal. Don't share ROMs or saves.

The app also sends anonymous notices about which games are opened and what fails. [This is exactly what it sends](../README.md#what-the-app-sends).
