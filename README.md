# whats-in-da-box?

[Play on Reddit](https://www.reddit.com/r/specimen_lab_dev/comments/1xwk4jl/whatsindabox_scan_think_guess/) · [App listing](https://developers.reddit.com/apps/specimen-lab) · [Devpost](https://devpost.com/software/specimen-mf83ec)

Setup status: real AI objects are bundled for November 14 through November 22, 2026. The OpenRouter key is configured with a $5 monthly cap. Automatic generation from Reddit still needs approval for the `openrouter.ai` fetch domain.

A pixel-art mountain workshop with a hidden 3D object. Pick your cuts, study the printed maps, then choose which of six different objects fits.

## How to play

1. Perform scans: Angle the cutting plane to collect cross-sections.
2. Analyze: Leave the lab with enough scans to piece the puzzle together. The more scans you take, the less points you can get.
3. Hypothesize: Find familiar shapes in your scans (pray u took enough), and chose the right one.

A scan costs 2 power. You start with 12 power and 1,000 points, and each scan lowers the possible score by 100. Guesses are separate: you get three, and each wrong guess costs 150 points.

Print at least one scan, then press **Ready to guess**. The confirmation shows your remaining points. You can go back for more scans or leave the lab. Once you leave the lab, you can't take any more scans. **Show maps** opens the saved cuts over the six choices.

Drag the objects to rotate them. Arrow keys also rotate, and Home resets the view. Replays, practice, guests, and local previews are unranked.

## Daily objects

OpenRouter designs six different objects for each UTC date as a small, validated JSON recipe. The recipe describes solid parts, curved profiles, hollow vessels, rims, handles, and small details. Three.js builds detailed meshes from that recipe. The scanner uses the same shapes and transforms, so a cut measures the object itself.

This uses a language model to design procedural geometry. It is not a Meshy-style text-to-3D model, a downloaded GLB, or a textured photogrammetry asset. The output is a real, rotatable 3D mesh, with dense curved surfaces.

The date selects a subject and generation seed. The completed recipe is saved once, then reused permanently. A seed alone does not guarantee identical AI output across provider changes. The saved recipe is the guarantee.

- The central app installation in r/specimen_lab_dev prepares objects up to a week ahead using OpenRouter background batches. This avoids Reddit's 30-second HTTP limit.
- Every installation reads the same dated recipe from the bundled launch set or that community's object wiki library.
- Six recognizable objects share misleading cross-sections. We compare central cuts at 0° and 90°, plus depths 0.25 and 0.5, when selecting decoys. New sets must have at least three plausible silhouettes on each of the first two cuts, and every pair must be distinguishable on other cuts. A private global seed picks the correct choice consistently across communities.
- The wiki contains all six choices, never the answer or an API key. Only approved contributors can edit it.
- Generation is locked and limited to three attempts per date. Pending batches are saved and polled without paying again. A failed publication reuses the already saved recipe.
- If a date isn't ready, the game reports that. It never silently gives different players different fallback objects.
- Existing track-game runs remain saved separately from the new object edition.

The object edition has only the scanner. Tilt and magnet remain part of the older track game and are not shown for these objects.

## Setup

Requires Node.js 24 or newer.

```sh
npm ci
npm run preview:api
```

In another terminal:

```sh
npm run preview
```

Open http://127.0.0.1:5173/game.html. The local preview uses a hand-authored coffee grinder fixture unless `assets/generated/YYYY-MM-DD.json` exists. The fixture is only for development and is never a production AI fallback.

To generate a real design locally, put `OPENROUTER_API_KEY` in the ignored `.env` file, then run:

```sh
npm run generate:object -- 2026-11-15
```

Running the command again keeps the saved design and sends no new AI request.

Use `npm run bundle:objects` to include the saved designs in the next app upload. Bundled recipes only match their exact dates. They never replace a missing day's object with an older one.

## Reddit configuration

Upload the app, then set these global settings with `npx devvit settings set SETTING_NAME`:

- `openrouter-api-key`: the OpenRouter key, encrypted by Devvit.
- `daily-seed-secret`: a random secret at least 32 characters long, shared across installations. Keep it unchanged after launch.
- `object-ai-model`: defaults to `google/gemini-3.1-pro-preview`, which accepts OpenRouter-funded background batches. OpenAI and Anthropic batch routes require separate provider keys on this account.
- `daily-objects-enabled`: leave `off` until the key and seed are configured, then set `on`.

After enabling, use the moderator menu **Prepare next daily object** to save the next missing date. Bundled dates are published without an AI request. Other dates start a background batch, and later checks collect the result. The hourly task keeps a seven-day buffer and runs only in the central community. A separate midnight UTC task creates the daily Reddit post. Old posts keep their date.

## Fetch Domains

`openrouter.ai` is used server-side for daily object generation through `/api/v1/batches`, with chat-completion requests inside each batch. Local generation uses `/api/v1/chat/completions`. Requests contain only the date, a seed, an object description, and the geometry schema. No Reddit usernames, user content, player actions, or leaderboard data are sent. The API key stays in encrypted Devvit settings and is never sent to the browser or wiki. This domain needs Reddit HTTP Fetch approval before automatic generation can run.

## Checks and upload

```sh
npm run type-check
npm run lint
npm test
npm run build
npm run deploy
```

Upload creates a test app version. Public directory publishing is separate. The game uses React, Three.js, Vite, Tailwind, Hono, and Devvit Redis. Scores, phase locks, guesses, action retries, and account ownership are checked on the server.

The mountain backdrop was generated with imagegen from a user-provided style reference. The UI uses bundled Press Start 2P and IBM Plex Mono fonts. See assets/mountain-art.md for the backdrop prompt and assets/submission/README.md for the promo artwork and gameplay video.

## Privacy

whats-in-da-box? stores your Reddit account identifier, username, game progress, and scores in Reddit's Devvit storage. Your username and score can appear on the community leaderboard. Runs and leaderboard entries expire after 90 days. Win dates are kept for streaks, up to the latest 400 dates. Guest play uses a random identifier saved in your browser. Tutorial preferences are also saved in your browser.

When daily AI objects are enabled, OpenRouter receives an object-generation prompt, date, seed, and geometry schema. It does not receive player identifiers, Reddit content, guesses, or scores. The shared object library contains generated game content, not player data. whats-in-da-box? does not add an advertising or tracking service. Reddit and OpenRouter also apply their own service policies.

For questions or a request about your game data, contact u/OGness302 on Reddit.

## Terms

whats-in-da-box? is a free prototype game. Play according to Reddit's User Agreement and community rules. Scores are for the game leaderboard and have no cash value. Features and puzzles may change as the game is developed. Replays and practice do not earn ranked scores. Contact u/OGness302 on Reddit about game issues.
