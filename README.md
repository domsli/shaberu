# Shaberu

An offline Japanese dictionary for iOS, built for learners who mine vocabulary into Anki. It uses Yomitan-format dictionaries and sends Notes to AnkiMobile.

Licensed under GPL-3.0-or-later (see `LICENSE` and `docs/adr/0002-gpl-3-license.md`).

## Layout

- `src/engine/` — the core engine: plain TypeScript with no React Native imports. It owns importing, searching, Deinflection, Note building, Sent Notes and History. It talks to SQLite through the small driver interface in `src/engine/sql.ts`.
- `src/engine/drivers/better-sqlite3.ts` — the Node driver used by tests and CI.
- `src/services/` — app-side glue (the `expo-sqlite` driver, downloads, Files picker, AnkiMobile handoff).
- `src/app/` — Expo Router screens. They stay thin over the engine.
- `scripts/` — the CI build of the Bundled Dictionary.

## Development

```sh
npm install
npm test            # engine tests in Node against real SQLite
npm run typecheck
```

iOS builds go through EAS (development happens on Windows):

```sh
npx eas-cli@latest build --profile development --platform ios
npx expo start --dev-client
```

## Attribution

`src/engine/deinflection/` is ported from [Yomitan](https://github.com/yomidevs/yomitan)'s Japanese language transforms and transformer engine (GPL-3.0-or-later, © Yomitan Authors). Each ported file names its upstream source and commit.
