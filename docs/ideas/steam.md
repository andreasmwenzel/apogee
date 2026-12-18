# Steam release

Apogee is a browser game. Many Steam games are web games in a desktop wrapper, and the [release](../releases.md) already builds a self-contained `Apogee.html`, so most of the work is already done.

## Wrapper options

| Option                               | Pros                                                                                                                                                             | Cons                                                                                                                        |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Electron (bundles Chromium and Node) | Same engine as our Chrome suites, so what ships is what's tested. Node can run the `server/` code and TypeScript simulation locally. Mature Steamworks bindings. | Download of 150 MB or more. Uses more memory.                                                                               |
| Tauri (OS webview, Rust backend)     | Small download and low memory. Fits a future Rust simulation core.                                                                                               | A different browser engine on each OS. Linux and Steam Deck get WebKitGTK, whose WebGL is weakest. Needs new test coverage. |
| NW.js                                | Similar to Electron, slightly simpler.                                                                                                                           | Smaller community and tooling.                                                                                              |
| Native port                          | Best performance.                                                                                                                                                | A rewrite.                                                                                                                  |

Start with Electron. The Steam Deck runs Linux, which is where Tauri is weakest. Revisit Tauri if the simulation core moves to Rust.

## Integration

- **Saves.** Hosted systems sync through Convex and object storage, so the hosted cloud stays the one source of truth. Steam Cloud backs up local-mode save files only. Two sync systems on the same data would fight each other and get around the revision check described in the [hosted plan](../solar-systems.md).
- **Identity.** The server verifies a Steam session ticket with Steam's web API and maps it to a Convex account. Players who use both the browser and Steam link their accounts.
- **Co-op hosting.** The host's app could run the authoritative physics for their own solar system, with Steam's relay network carrying traffic without exposing IPs. Casual co-op would then cost us nothing to host. Hosted solar systems and the Atlas still exist alongside it. Tracks from host-run sessions are marked as [player-reported](offline-play.md#flight-data).
- **Steam Deck.** Controller support through Steam Input, and the UI checked at 1280×800. The [design guide](../design.md) already covers touch and scaling.
- **Achievements and overlay.** Achievements are simple through the SDK. The overlay can be unreliable over WebGL in Electron and needs testing.

## Business and licensing

- Steam charges a one-time fee per app, takes a revenue share and reviews the build before release.
- The repository is GPL-3.0-only, and the Steamworks SDK is proprietary. Selling GPL software is fine, but linking it with a proprietary SDK is a known compatibility issue. A copyright holder can add a linking exception, which gets harder once there are outside contributions or GPL dependencies. Resolve this before taking contributions that would complicate it.
- One possible model is a free browser version and a paid Steam version that adds Cloud saves, achievements and easy co-op hosting.

## Keep the door open

- Keep the simulation free of browser-only APIs, as [architecture](../../ARCHITECTURE.md) already requires, so it can run in a desktop main process.
- Keep the physics server a separate process with a narrow interface: commands in, snapshots and events out. That lets the host's app run it locally.
