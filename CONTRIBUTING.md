# Contributing to ss-link

Thanks for stopping by. You don't need to know the project, or even how to code.

**Write in English or Spanish, whichever you prefer:** issues, pull requests, code comments and test names. The internal docs and the existing comments are in Spanish. If something is unclear, just ask.

## Without coding

- **Test your game** and [tell us whether it works](https://github.com/SamuelFriasNieto/ss-link/issues/new?template=he-probado-mi-version.yml), even if everything is perfect: we have only checked a few versions.
- **Report a bug or suggest an idea** on [Discord](https://ss-link-app.vercel.app/discord) or with [one of the forms](https://github.com/SamuelFriasNieto/ss-link/issues/new/choose).
- **Translate the app into another language.** Copy the `src/texts/en.ts` of each package, translate the texts and open a pull request, even with just one package: we can do the wiring.

The repository is public. **Don't upload or link to ROMs, saves or BIOS files**, and don't ask where to get them.

## With code

1. Pick something. Issues labelled [`good first issue`](https://github.com/SamuelFriasNieto/ss-link/issues?q=is%3Aopen+label%3A%22good+first+issue%22) are small and don't require knowing how the game works inside. Leave a comment saying you're taking it, so two people don't do the same work. If it's something big, let's agree on it in the issue first.
2. Fork the repository and set up the project as described in [Getting started](README.md#getting-started). You need Windows 11, Node 24 and pnpm 10. To work on the website, `pnpm --filter @ss-link/site run fetch-media` also downloads its clips.
3. One branch per change, writing the test first when there is logic. Names in the code are in English. Texts shown in the app go in `src/texts/` of their package, in every language of the app (`es.ts`, `en.ts`, `pt-BR.ts` and `fr.ts`); if you don't speak one of them, write them in English there and we'll translate them in the review.
4. When you commit, your files are formatted for you, and format, lint and types are checked; tests and the build, when you push. Packages that have not changed are skipped. To run them all: `pnpm format:check && pnpm lint && pnpm typecheck && pnpm test && pnpm build`.
5. Open the pull request with the template. The title must be in English and look like `type(scope): description`, for example `fix(desktop): copy the room code without spaces`, because the release notes are made from it. If the change is visible, add a screenshot.

A person looks at every pull request before merging it. If yours goes quiet, don't be shy about asking.

## Finding your way around

- [Project structure](README.md#project-structure): what is in each folder.
- Architecture map (in Spanish): run `pnpm architecture --open`. It is built from the code and shows which package uses which. If you change that, a test asks you to run it again and commit `tools/architecture/snapshot.txt`.
- [Testing the app](docs/probar-la-app.md) (in Spanish): without clicking, or with two players on the same PC.
- [`CLAUDE.md`](CLAUDE.md) (in Spanish): the rules of the project. It's written for AI agents but applies to everyone: which layer may use which, and how things are tested. Each package has its own short one. The agent reviews when pushing a branch are only required if you use Claude Code.
- [`docs/adr/`](docs/adr) (in Spanish): why things are the way they are.

By contributing you agree that your code is published under the project's license, GPLv3.
