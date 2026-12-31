# ss-link

**Two saves. One shared world.** ss-link connects your Pokémon game with your friends' over the internet. Everyone plays their own save, you see each other on the map, and you battle side by side.

[![Two ss-link windows, Leo's and Ana's, showing the same moment in both games](https://ss-link-app.vercel.app/media/share.jpg)](https://ss-link-app.vercel.app/)

**[See it in action](https://ss-link-app.vercel.app/)** · **[Download for Windows](https://github.com/SamuelFriasNieto/ss-link/releases/latest/download/ss-link-Setup.exe)** · **[On a Mac](#on-a-mac)** · **[How to play](docs/playing.md)** · **[Supported games](docs/games.md)** · **[Discord](https://ss-link-app.vercel.app/discord)**

- **See each other on the map.** Join the same room with a code, up to eight players, and your friends walk around in your game.
- **Battle together.** When a trainer challenges your partner, you can jump in and fight the battle as a team. You can also battle each other.
- **Share the story.** The badges your partner wins arrive in your save too.
- **The guide is built in.** Which wild Pokémon and items are nearby, what each Pokémon will learn, and who you are up against.
- **Plus what you expect from a good emulator:** speed from 0.5× to 5×, save states, controller support, widescreen and eight themes.

It works with Pokémon HeartGold, SoulSilver, Platinum, Diamond, Pearl, Black and White. **Pokémon X and Y** (3DS) are just starting: you can play, save and share a room where you see each other on the map, with each other's team and location, play the story as partners, battle trainers together, battle beaten ones again, heal your team, keep wild Pokémon away and get instant text, and [the rest is on its way](docs/playing.md#pokemon-x-and-y). **Pokémon Emerald** (Game Boy Advance) isn't in the installed app yet, only in the development version. With the English or Spanish game you can play, save, and see your team, your opponent, the wild Pokémon and items around you and, in a room, your friends on the map with their teams, heal your team, keep wild Pokémon away, and [the rest is on its way](docs/playing.md#pokémon-emerald). [Check your game and language](docs/games.md). You need your own ROM: there are none here, and we won't tell you where to get one. This is a fan project, not affiliated with Nintendo, Game Freak or The Pokémon Company.

**The app is in English, Spanish and Brazilian Portuguese; the website, in English and Spanish.** The app follows your system's language, and you can change it in **Settings → Appearance**. If you'd like to add another one, [you can help](CONTRIBUTING.md). Your game can be in a different language.

<a id="instalar"></a>

## Install

For 64-bit Windows 10 or 11 ([on a Mac](#on-a-mac), you build it yourself). All you need is your own ROM. Pokémon X and Y also need a graphics card, or integrated graphics, with Vulkan 1.1 and up-to-date drivers.

1. Download `ss-link-Setup.exe` from the [latest release](https://github.com/SamuelFriasNieto/ss-link/releases/latest) and open it.
2. Windows warns you that it doesn't know the publisher, because the app isn't digitally signed: click **More info → Run anyway**.
3. The app installs and opens by itself. You'll find it on the desktop and in the Start menu.

The guide explains [what to do if Windows blocks it](docs/playing.md#if-windows-blocks-it), and [how it updates and how to uninstall it](docs/playing.md#new-versions-and-uninstalling).

### On a Mac

There's no download for macOS yet: you build the app once, and then it opens like any other. It needs macOS 13.5 or later. It has been tested on a Mac with Apple Silicon, but not on an Intel one: [tell us](#found-a-bug) how it goes.

1. Install [Node 24](https://nodejs.org/), [CMake](https://cmake.org/download/) (or `brew install cmake`) and Apple's command line tools, version 15 or later (`xcode-select --install`).
2. In the Terminal, in the folder where you want the code:

   ```bash
   git clone https://github.com/SamuelFriasNieto/ss-link
   cd ss-link
   npx -y pnpm@10 install
   npx -y pnpm@10 --filter @ss-link/desktop run installer:macos
   ```

   The first time it also builds the emulators, so it takes a few minutes.
3. Open the `.dmg` it leaves in `apps/desktop/installer/`, in a folder with the version number, and drag **ss-link** to Applications.

It doesn't update itself. For a new version, run `git pull` and the last two commands again. Your saves stay where they are.

What you build is the code of that day, which can be newer than the release your friends have, even if both apps show the same version. If something doesn't work between you, that may be why.

## What the app sends

Each time you open a game, the installed app sends an anonymous notice to [PostHog](https://posthog.com), on servers in the EU, so we know how many people play and which games. It says which game it is, the app version and whether it's the first one that day. It has no name and no identifier that could tell one player from another, your IP address isn't stored, and nothing from your ROM or your save is sent.

If something goes wrong, the app also sends the error and which part of our code it happened in, or what didn't work (for example, a feature that isn't available in that game, or a file it couldn't open, without saying which), with the game and the app version. It removes file paths, the names of your games and saves, and your Windows user name from the error first.

The rooms server only reports how many players and rooms there are and how busy it is, never codes, names or messages. There is no setting to turn this off. An app you build yourself sends nothing.

## Found a bug?

ss-link is in open beta, so expect some. Tell us on [Discord](https://ss-link-app.vercel.app/discord) or with [a GitHub form](https://github.com/SamuelFriasNieto/ss-link/issues/new/choose), and include what **Settings → Diagnostics → Copy** gives you. Don't share ROMs or saves.

## Contribute

Every bit helps: testing your version of the game, translating or coding. [`CONTRIBUTING.md`](CONTRIBUTING.md) explains how to start, and there are [small tasks for your first contribution](https://github.com/SamuelFriasNieto/ss-link/issues?q=is%3Aopen+label%3A%22good+first+issue%22). You can write in English or Spanish.

## Development requirements

- Windows 11 x64 or macOS, Node 24, pnpm 10. On a Mac, also CMake and Apple's command line tools 15 or later (`xcode-select --install`), because the emulator cores are built there.
- To open a game, your own ROM (for example Pokémon SoulSilver Spain, code `IPGS`). **ROMs are not included and must never be added to the repository.**

<a id="puesta-en-marcha"></a>

## Getting started

```bash
npm i -g pnpm      # once, if you don't have pnpm
pnpm install       # also installs the git pre-commit and pre-push hooks
pnpm fetch-core    # downloads the emulator cores (melonDS DS, Azahar and mGBA) to cores/ (pinned versions, ADR 0016). To build your own: tools/core/*/LEEME.md. On a Mac it always builds them, which takes a few minutes the first time (ADR 0081)
pnpm format:check && pnpm lint && pnpm typecheck && pnpm test && pnpm build
```

To open the app: `pnpm --filter @ss-link/desktop start`. To test it without clicking, or with two players on the same PC, see [`docs/probar-la-app.md`](docs/probar-la-app.md) (in Spanish).

<a id="estructura"></a>

## Project structure

It's an Electron app with a hexagonal, plugin-based architecture: games, consoles and features can be added without touching the core. The emulators are libretro cores: melonDS DS for the DS, Azahar for the 3DS and mGBA for the Game Boy Advance (not in the app yet).

```
packages/
  core/                      the core: ports, capabilities, events, session (knows nothing about games)
  systems/nds/               Nintendo DS: memory map, ROM header and its files
  systems/3ds/               Nintendo 3DS: screens, memory, ROM header and its files
  systems/gba/               Game Boy Advance: screen, memory and ROM header
  families/pokemon/          what all Pokémon games share: capabilities, Gen 4 codecs, network format
  engines/pokemon-gen3/      Emerald: your live team, position, Pokédex, wild Pokémon, map items, current battle and friends on the map, with the game's own names, icons and moves, plus instant text, healing and repel
  engines/pokemon-gen4/      HeartGold/SoulSilver, Platinum and Diamond/Pearl: code + versions/*.json (data for each version)
  engines/pokemon-gen5/      Black/White: friends on the map, the shared story, battles with a partner and against each other, experience sharing and the level cap, and what the app reads: team, position, Pokédex, names, icons, level-up moves, the current battle, wild Pokémon and map items; widescreen and instant text
  engines/pokemon-gen6/      X/Y: your live team and position, names, icons, wild Pokémon, map items, friends on the map, shared story, trainer battles with a partner, rematches, healing, Repel and instant text
  features/status-panel/     your team, with the icons from your ROM (engine logic + React UI)
  features/friend-panel/     friends panel: the teams of the other players in the room, and your partner
  features/friends-on-map/   the other players in the room, walking around in your game
  features/exp-share/        experience for the Pokémon that don't battle
  features/instant-text/     game messages shown at once instead of letter by letter
  features/rematch/          battle Trainers and Gym Leaders you have already beaten again
  adapters/                  libretro-desktop, storage-fs, ui-bridge-electron, network-websocket (rooms)
apps/desktop/                the Electron app (composition root: src/plugins.ts)
apps/rooms-server/           rooms server: Cloudflare (Workers + Durable Objects) and local Node
apps/site/                   the public website: static pages, no framework
tools/                       layer rules, harness gate, pinned core, next release number, ADRs, two copies of the app for multiplayer testing, memory research
docs/adr/                    architecture decisions
```

These are written in Spanish; a browser or AI translation is enough to follow them:

- [`CLAUDE.md`](CLAUDE.md): which layer may use which, and how we work (with or without AI agents).
- [`docs/adr/`](docs/adr): why things are the way they are.
- [`docs/herramientas.md`](docs/herramientas.md): adding a game version, finding memory addresses and checking things with the real game.
- [`docs/publicar.md`](docs/publicar.md): how a version is released.

## License

GPLv3. The emulator cores keep their own licenses: melonDS DS and Azahar are GPLv3, mGBA is MPL-2.0.
