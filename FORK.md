# Fork notes

This is a fork of [alexvilelabah/age-of-ai](https://github.com/alexvilelabah/age-of-ai) (MIT).
This file tracks **only what the fork adds**. The upstream code is left as it is.

Remotes:

- `origin` → `github.com/Alorse/age-of-ai` (this fork)
- `upstream` → `github.com/alexvilelabah/age-of-ai` (pull updates with `git fetch upstream && git merge upstream/main`)

## Run locally

```bash
npm install
npm run dev:server   # WebSocket server on :8080
npm run dev:client   # Vite client on :5199 (proxies /ws to :8080)
```

Open http://localhost:5199.

## Tests (fork features only)

```bash
npm test -w server
```

| File | Covers |
|---|---|
| `server/test/game-save.test.ts` | `Game.serialize()` / restore round trip, player-id remapping, resume after load, no aliasing of live state |
| `server/test/saves.test.ts` | Save store: email normalization, per-email scoping, email never stored in clear, owner-only delete, path traversal, 20-save cap |
| `server/test/fake-rooms.test.ts` | Fake showcase rooms are off by default; `FAKE_ROOMS=1` restores them |
| `server/test/spawn-position.test.ts` | Trained units spawn in front of the building (toward the camera) |
| `server/test/lobby-save.test.ts` | End to end through `Lobby`: save in a match, simulated server restart, list by email, load (paused, with an immediate snapshot), resume, other emails denied |

## Features

### 1. Visible pause

Upstream already had a server-side pause, but it was reachable only with the `P` key.

- A pause/play button sits next to the settings gear (`client/src/screens/game.ts`, `.game-actions` in `style.css`).
- The pause notice has **Resume** and **Save game** buttons (`.pause-actions`).
- Pause affects everyone in the room; any player can pause or resume, the same as upstream.

### 2. Save and resume games, keyed by email

There is no login. The email acts as the key: whoever types the same email sees the same saved games. There is no password, by design.

**Flow**

- In a match, **Save game** asks for an email, which this browser remembers in `localStorage`. The server writes a snapshot.
- In the lobby, **Saved games**: type the email to list your games, then **Resume** or **Delete**. Delete needs a second click to confirm.
- A resumed game starts **paused**, so you can get your bearings first.

**How it works**

- `Game.serialize()` in `server/src/game/room.ts` dumps the full simulation state as plain JSON: map, blocked grids, units (including garrison and cargo), buildings, resources, techs, sheep, market prices and tick. The bot AI keeps no memory of its own, so nothing else needs saving.
- On load, `new Game(..., { state, idMap })` rebuilds the state and remaps the saved player ids to this session's connection ids, because ids reset whenever the server restarts.
- The loader takes their own human slot: the one saved from the same browser, otherwise the first human slot still alive. **Other human slots become bots.**
- Storage: `server/src/saves.ts` writes one JSON file per save to `server/saves/` (git-ignored; override with `SAVES_DIR`). Only the **sha256 of the email** is written to disk. At most 20 saves per email; the oldest is dropped.
- Protocol (`shared/src/protocol.ts`): `saveGame`, `listSaves`, `loadSave` and `deleteSave` go from client to server; `gameSaved` and `saveList` come back.

**Known limitations (saves)**

- Anyone who knows an email can see, load and delete its saves. A password or magic link would be the next step if that matters.
- Multiplayer saves resume as single player: friends' slots are played by bots.
- Switching language mid-match leaves the new pause and save buttons in the old language until the next match. The upstream pause notice and minimap have the same limitation.

### 3. No fake "in game" rooms

Upstream's lobby lists 4–6 made-up rooms that are always "in game". They are generated from the clock in `generateFakeRooms`, so an empty lobby looks busy. In a local copy they are just confusing, so the fork turns them **off by default**. Set `FAKE_ROOMS=1` when starting the server to bring them back. The function itself is kept, so upstream's `scripts/fakerooms_test.ts` and future merges keep working.

### 4. Trained units spawn in front of the building

Upstream placed a newly trained unit on the first free tile of the ring around the building. That ring starts at the top-left corner, which in the isometric view (`screenY ∝ x + y`) is **behind** the building, so new units were hidden. `findFreeSpotNear` in `server/src/game/room.ts` now sorts the ring by depth: front tiles first, and on ties the tile closest to the building's vertical axis. If the front is blocked, it falls back to the next free tile toward the back.

### 5. Idle villagers are easier to notice

Upstream already had an idle-villager button: the villager icon and number in the top bar, also on the `.` key and the 👷 minimap button. Each click selects the next idle villager and centers the camera on it. It was easy to miss, so the fork adds:

- **Label and glow:** the button reads "2 idle" / "2 desocupados" / "2 ociosos" instead of a bare number, and pulses gold while any villager is idle (`.idle-vil.pulse`; turned off under `prefers-reduced-motion`).
- **Notice:** when the idle count goes **up**, a clickable notice appears under the top bar for 5 s. Clicking it jumps to the next idle villager. A soft two-note sound plays (`Sfx.villagerIdle`; a `sounds/idle` sample overrides it if added). It is throttled to once every 8 s, and the sound is skipped when the new idle villager was just trained, since the "trained" sound already plays. Logic lives in `GameScreen.checkIdleVillagers` (`client/src/screens/game.ts`).
