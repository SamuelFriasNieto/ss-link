# Supported games

Look for your game and its language before you download [ss-link](playing.md).

## Games and languages

| Game | English | Spanish | Other languages |
|---|---|---|---|
| Pokémon HeartGold | ✅ Tested | 🟡 Should work | 🟡 Should work |
| Pokémon SoulSilver | 🟡 Should work | ✅ Tested | 🟡 Should work |
| Pokémon Platinum | ✅ Tested | ✅ Tested | 🟡 Should work |
| Pokémon Diamond | 🟡 Should work | ✅ Tested | 🟡 Should work |
| Pokémon Pearl | ✅ Tested | 🟡 Should work | 🟡 Should work |
| Pokémon Black | 🟡 Should work | ✅ Tested | 🟡 Should work |
| Pokémon White | ✅ Tested | ✅ Tested | 🟡 Should work |
| Pokémon X | ✅ Tested | ✅ Tested | ✅ Tested |
| Pokémon Y | ✅ Tested | ✅ Tested | ✅ Tested |
| Pokémon Omega Ruby | ✅ Tested | ✅ Tested | ✅ Tested |
| Pokémon Alpha Sapphire | ✅ Tested | ✅ Tested | ✅ Tested |
| Pokémon Emerald | ✅ Tested | ✅ Tested | ❌ Not yet |

- ✅ **Tested**: we've played it with ss-link.
- 🟡 **Should work**: the app is made for every language of these games, but we haven't tested this one thoroughly. If you try it, [tell us how it went](https://github.com/SamuelFriasNieto/ss-link/issues/new?template=he-probado-mi-version.yml).
- ❌ **Not yet**: you can play and save, but the app can't read the game, so it shows neither your team nor your friends'.

You and your friends can play in different languages. To know which games can meet in the same room, look at [the guide](playing.md#which-games-can-meet).

### Pokémon X and Y

Each cartridge has several languages, and it works in whichever you chose when you started your save. We've only tested **European** cartridges, in **version 1.0** and without updates. Others may not work.

They do [almost everything the others do](playing.md#pokémon-x-and-y). They also need:

- A graphics card, or integrated graphics, with **Vulkan 1.1** and up-to-date drivers. If yours doesn't have it, the app tells you when you open the game.
- A processor with SSE4.2, which almost every PC since 2011 has.
- About 1.5 GB of free memory while you play.

### Pokémon Omega Ruby and Alpha Sapphire

**They aren't in the installed app yet**: for now, only in the development version.

They work like [X and Y](#pokémon-x-and-y), and need the same. We've only tested the **European** cartridges, **revision 2**: Omega Ruby playing in English and in Spanish, and Alpha Sapphire in Spanish.

With your partner, you share the eight Gym Leaders, your rival, Wally, Team Aqua, Team Magma and the Trainers on the maps. Each of you still fights the Team's boss in Seafloor Cavern and the battle beside Steven on Southern Island. In the League, you can battle side by side, the first time and the second.

### Pokémon Emerald

**It isn't in the installed app yet**: for now, only in the development version.

It's the first Game Boy Advance game: you can play, save, see the wild Pokémon and items around you, and your friends on the map with their teams, and play the story together, but [some of what ss-link adds isn't there yet](playing.md#pokémon-emerald). We've tested the Spanish game and the American one in English.

### Other games

Any other game, such as FireRed, Ruby or Black 2, doesn't work yet: the app says it isn't supported and doesn't open it. If you'd like one, tell us on [Discord](https://ss-link-app.vercel.app/discord).

## Which ROM you need

A ROM is a file with a copy of your cartridge. It has to be yours: ss-link doesn't include any, and we won't tell you where to get one.

| Games | File | Watch out for |
|---|---|---|
| HeartGold, SoulSilver, Platinum, Diamond, Pearl, Black and White | `.nds` | If it's in a `.zip`, extract it first |
| X, Y, Omega Ruby and Alpha Sapphire | `.3ds` or `.cci` | It has to be complete and **decrypted**. If it's encrypted, the app tells you |
| Emerald | `.gba` | If it's in a `.zip`, extract it first |

The tested English games are the European ones, except White, which is the same in the USA and Europe, and Emerald, which is the American one.

## What the app tells you about your ROM

When you choose your ROM, the app looks at what's inside, not at its name. This is what may happen:

- **It opens without saying anything**: it's exactly one of the versions we've tested.
- **It says that this version hasn't been tested**: it's one of these games, but in another language or region, or with some change inside, such as a ROM hack. Click **Use it anyway** to play. In the games marked with ✅ or 🟡, most things should work. If something doesn't, the app tells you or turns it off.
- **It says that the game isn't supported**: it isn't one of the games in the table.
- **It says that it's a modified version it can't read**: it's a ROM hack of Emerald that changes the game too much. Try the original game.

To see which one is yours with the game open, go to **Settings → Diagnostics → Recognized**.
