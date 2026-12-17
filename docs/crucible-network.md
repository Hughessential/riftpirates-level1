# The Crucible multiplayer

## Two pilots on one computer

Run `npm ci` once if dependencies are missing. Run these in separate terminals at the checkout root.

```sh
npm run arena
```

```sh
npm run arena:server
```

Open [The Crucible](http://127.0.0.1:8000/?lab=1&arena=crucible) in two side-by-side browser windows. Use the server address `ws://127.0.0.1:8787`. The Vite game and the match server are separate processes. Solo play only needs Vite.

1. In **Launch**, choose **Duel**, set a pilot name, ship and loadout, then select **Local / LAN duel** and **Host private room**. Copy the eight-character room code from the lobby.
2. In the second window choose a different pilot name and ship. Select **Local / LAN duel**, enter the code and select **Join room**. Check that both pilots appear.
3. Both pilots click **Ready**. The three-second countdown starts once every occupied human seat is connected and ready. For larger groups wait for everyone to join before the last person clicks **Ready**. Menus and developer tools do not pause the server. Use separate computers for simultaneous independent keyboard and mouse control.
4. The host can restart to return everyone to the lobby. Both pilots ready up again to play another round. Explicit leave releases a seat immediately. The next connected pilot becomes host if the original host leaves.

Both pilots can press **1** or open **F2 → Powers** to use Black Armor. The server applies five seconds of protection and a twenty-second cooldown after it ends. God Mode, Ultra-Ultimate, timing edits and cooldown resets are solo controls. Use matching game and server builds for protocol version 3.

For a fast damage test set spawn spacing to 500 m, a score limit of one and spawn protection to zero before hosting. The initial ships face each other. Hold primary fire with the other pilot stationary.

## Two computers on a trusted LAN

Use a private network you control. No public forwarding, tunnels, external server, account or online service is needed. Traffic is unencrypted. Keep the room code private. Shut down both processes with Control-C after the test.

1. On computer A identify the active private IPv4 address in network settings. On a Mac using Wi-Fi, `ipconfig getifaddr en0` often prints it. This example uses `192.168.1.25`. Substitute A's actual address below.
2. On A, build and serve the game from the checkout in one terminal. Binding the preview to the LAN address keeps the development server local.

   ```sh
   npm ci
   npm run build
   npx vite preview --host 192.168.1.25 --port 8000 --strictPort
   ```

3. In a second terminal on A, run `npm run arena:lan`. This enables WebSocket connections from private IPv4 addresses. The ordinary `npm run arena:server` binds to loopback only.
4. Both computers open `http://192.168.1.25:8000/?lab=1&arena=crucible`. Both use `ws://192.168.1.25:8787` in the arena. Computer B needs a browser only. Entering `127.0.0.1` on B would connect to B itself.
5. A hosts. B enters A's code and joins. Both ready up as above. If B cannot connect, check the LAN IP, guest Wi-Fi isolation and access to A's TCP ports 8000 and 8787 from the private subnet. Keep the firewall enabled.

## Match rules and ownership

Duel reserves exactly two human seats. Free-for-all and Team Deathmatch allow up to eight ships including any AI seats reserved by the host. The **Reserve slots for bots** field in **Local / LAN match** defaults to zero. The separate **Bots** field controls solo setup and shows the server’s reserved AI count while connected. At least two humans must join even when bots are enabled. The first two pilots join opposite teams. **Match → Team 1 size** defaults to zero for alternating seats. A nonzero value fills Team 1 to that size, keeping at least one opponent. For 2 vs 6 with two human pilots, set player slots to eight, Team 1 size to two and reserve six bot seats before hosting. A permanent departure that leaves one side empty returns the room to the lobby and rebalances the remaining pilots. Only the lobby accepts new pilots. Equal loadouts use the host's class, build and weapons while preserving each pilot's visual hull. The lobby shows the effective loadout. Leaving restores the pilot’s solo selections. Disable equal loadouts before hosting to compare builds.

Each room owns a headless shared simulation. The server owns the clock, IDs, spawn protection, loadouts, pose, collisions, weapon cooldowns, projectiles, shields, hull, damage, scoring, winner and respawns. The server forces practice cheats off. The host can adjust shared gameplay values during a test. Seed, densities, landmark scale, mode, capacity, team size and loadout policy are fixed for the room. A guest cannot restart or configure the match. Saved profiles and campaign progression are never part of the protocol.

## Transport and latency

- `server/index.js` uses a dedicated Node WebSocket listener with the `ws` package and the browser's native WebSocket client. Ordered delivery simplifies event handling on a low-latency trusted LAN. Reliable transport can stall during packet loss.
- `shared/protocol.js` defines accepted axes, actions, addresses and protocol version. The server checks browser origins, constrains sizes to 8 KiB per inbound message, rate limits traffic, validates numbers and rejects unauthorized state changes. Players send sequenced intent only. Each pilot gets one simulation input per tick even if several messages arrive together. Held inputs expire after 200 ms of silence. One-shot actions do not repeat.
- `server/Room.js` advances at a target of 60 fixed steps per second and publishes state at 20 Hz, plus immediate lobby and transition messages. The deterministic world uses the same seed and settings on each client. Frames include dynamic state, newly generated events and input acknowledgements. The server never streams the scene graph.
- Version 3 accepts select, cycle and release intent. Each recipient gets their own selected ID, acquisition fraction and lock state. A missile assignment is visible only to the shooter and intended victim. Clients still receive the world poses needed by the renderer. The HUD independently checks sensor range and cover. Targeting preferences, previews, diagnostic vectors and solo mechanics never travel with player intent.
- The server validates cone, range, hostility, cover and roll state again when launching. Rooms use a single guided target. Damage confirmations come from server event IDs. Clients reject stale frames and repeated event IDs. See the [targeting guide](crucible-targeting.md) for the visual estimator and solo salvo rules.
- `src/arena/Network.js` predicts local flight with shared movement code. Each frame restores authoritative state, discards acknowledged inputs and replays remaining intent. Remote players interpolate positions and quaternion orientation over a snapshot interval. Respawns snap. Prediction compensates for short input delays. Hits use server time without historical target rewind. The server reports measured scheduler ticks per second after the first sampling interval. Snapshot rate and ping are measured by each client.
- A dropped socket retains its seat for eight seconds, clears held controls and leaves the ship vulnerable. The client automatically retries with an in-memory, single-use reconnect token. Reloading the page discards that token. When fewer than two human seats remain after a leave or expiry, the room returns to the lobby. Empty rooms disappear. No room persists through a server restart.

## Tests

`node tests/targeting-network.mjs` tests lock privacy, rejected overrides, fresh launch validation, replay rejection and recovery. `node tests/crucible-network.mjs` runs loopback integration with an ephemeral port. It exercises real independent network clients, invalid and unauthorized control rejection, score and respawn authority, reconnect, rematch, host transfer, eight network pilots and a mixed bot team match with an injected 65 ms input delay. No Vite instance is needed for this command.

For the browser suite, start `npm run arena` and run `npm run test:arena:network`. Set `CHROME_PATH` to the Chrome executable when using a custom installation and `RIFT_TEST_URL` for an alternate Vite base URL. This launches two independent headless browser processes, starts a temporary loopback server, plays a duel and rematch, and writes `shots/crucible/multiplayer.png` and `shots/crucible/duel-performance.json`. The profile samples two seconds of the opening formation with both clients rendering. The loopback test does not establish physical Wi-Fi performance or internet readiness.

The default browser test requests SwiftShader at 700 × 460 and Low quality. This command requests hardware acceleration on both clients, using Metal on macOS. Check the actual renderer and drawing buffer recorded in `shots/crucible/duel-performance-gpu.json`. The corresponding screenshot is `shots/crucible/multiplayer-gpu.png`. The two sets of results are kept separately.

```sh
ARENA_GPU=1 ARENA_WIDTH=1920 ARENA_HEIGHT=1080 ARENA_QUALITY=High node tests/crucible-multiplayer.mjs
```
