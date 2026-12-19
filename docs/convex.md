# Convex development

Use Node 24 and `npm ci`. Claude and Codex use the same commands from the checkout root. The CLI and its docs in `node_modules/convex/docs/` match the lockfile.

| Command                 | Target                   | What happens                                                      |
| ----------------------- | ------------------------ | ----------------------------------------------------------------- |
| `npm run test:convex`   | Temporary local database | Check functions, admission, persistence and ownership             |
| `npm run test:hosted`   | Temporary local database | Run the Convex checks and the browser flow against the last build |
| `npm run demo`          | Temporary local database | Build and try the hosted app with a synthetic pilot               |
| `npm run dev:hosted`    | Shared hosted dev        | Serve the last build locally with real WorkOS sign-in             |
| `npm run convex:status` | Shared hosted dev        | Show the deployment URL and function signatures                   |
| `npm run convex:dev`    | Shared hosted dev        | Push this checkout's functions immediately and watch for changes  |

## Work in parallel

Use `npm run test:convex` after changing Convex code. Each run copies the functions to a temporary project, runs a fresh local backend and removes the project. It checks that a verified owner can be provisioned, uninvited visitors are denied, concurrent sign-ins agree and a renamed pilot survives a restart. The first run downloads the backend version pinned in [the test runner](../scripts/test-convex.ts). Later runs reuse the cached binary. No account or deploy key is required. Keep the smoke query in `tests/` so it stays out of hosted builds.

Keep `npm run check` independent of hosted services. Use synthetic players, a fake identity provider and temporary storage for automated tests. Keep the standalone game playable offline.

## Try the hosted app locally

Run `npm run demo` to build the game and start a loopback demo with an isolated Convex database and a synthetic pilot. Open the printed **login URL** in two separate browser profiles. Choose **New solar system** and pick a color. Create a Career system in one window, create a Sandbox system in the other and switch between them. Both windows should show the same selection and UTC timestamps. Ctrl+C ends the demo and discards its database.

The demo generates a temporary key pair and changes only the disposable project's JWT verification key. The normal hosted server keeps using WorkOS. After a coordinated dev push, use `npm run dev:hosted` and sign in to the system picker. Choose **Play** and spend a few seconds in Assembly. Use **Pilot menu → Leave solar system** to try a different system. Reopen the first one in the other browser and check its mode and clock. Selecting a row leaves the current game alone. If another login has checked in within 30 seconds, starting play asks you to transfer control. Cancel or press Escape to leave the first device in control. Confirm to take over at the latest saved time. Leaving the game releases control on the final save.

Each system starts on its creation date. Personal systems pause when the owner leaves. Shared systems account for elapsed time when the next pilot connects. The last confirmed save survives a restart. Browser checkpoints and pending uploads are isolated by pilot and system. **Open local saves** in the system picker’s pilot menu opens the original browser records.

The [static SvelteKit app](../web/src/routes) uses one authenticated Convex client per tab. The [Node server](../server/hosted.ts) owns the HttpOnly session cookie and keeps the WorkOS refresh token in process memory. `GET /session` returns the public Convex URL and a random ID for this login. The [client](../web/src/lib/Session.svelte) includes that ID when requesting a short-lived access token from `POST /token`. A tab from a previous login cannot fetch a token for the next pilot.

The profile and picker use Convex directly. During play the Node server confirms the selected system, renews presence and forwards pilot preference edits to Convex. Browser uploads for Personal systems go straight to Convex File Storage. [Player admission](../convex/players.ts) checks the verified identity and session ID. [System functions](../convex/systems.ts) check ownership. On logout, Node closes the local session and asks Convex to revoke the session ID. This invalidates sibling tabs while preserving independent logins. If Convex is unavailable during sign-out, an issued access token may remain usable until expiry. Deploy the matching schema and functions before switching the hosted app.

### Keep Svelte updates small

- Read the subscription in the [page](../web/src/routes/systems/+page.svelte). Derive individual values with `$derived`. Avoid copying query data to a second store.
- Key the list by document ID. Each [row](../web/src/lib/SystemRow.svelte) derives its name, mode, UTC time and selection separately. A fresh result can contain new objects for unchanged rows.
- Keep the draft and submission state in the [form](../web/src/lib/CreateSystem.svelte). Remote changes should preserve focus and unsaved edits.

After building, run `npm run test:hosted` to check the [full flow](../tests/hosted.ts) against a disposable Convex deployment. Chrome observes DOM mutations during typing, token renewal, a pilot rename and remote selection. The test also reconnects a disconnected client, signs out with a second tab open and enters and leaves the game.

## Share one development deployment

The CLI and T3 read `CONVEX_DEPLOY_KEY` from the main checkout's Git-ignored `.env.local`. Use a [development deploy key](https://docs.convex.dev/cli/deploy-key-types) starting with `dev:`. Keep the file owner-only (`chmod 600 .env.local`). Never paste keys into chat, copy them between worktrees or put them in browser variables. After rotation restart the MCP session and any CLI watcher.

In a fresh Claude or Codex session in the Apogee T3 project, call the `convex` server's `status` tool first. Confirm the dev URL. Use `tables` to list tables, `data` to read up to 50 recent rows and `run` to call a deployed function by name, such as `players:current`. Mutations and actions can change shared data and trigger external services.

Coordinate before running `npm run convex:dev`. Only one checkout should publish functions at a time. Stop the watcher with Ctrl+C before handing off. Other checkouts can keep running local tests.

## Set up managed AuthKit for development

1. In the Convex dashboard, open the **development** deployment and choose **Settings → Integrations → WorkOS Authentication**. A team admin creates the [Convex-managed WorkOS team](https://docs.convex.dev/auth/authkit). If your email already belongs to a WorkOS team, add and verify an unused address or supported email alias in your [Convex profile](https://dashboard.convex.dev/profile) and select it in the integration. Leave the other team intact.
2. Provision the development environment for this deployment. Confirm that Convex lists `WORKOS_CLIENT_ID` and `WORKOS_API_KEY` in its environment variables. Keep the API key server-side. The scoped deploy key cannot create the team.
3. Open the linked WorkOS dashboard and [disable public signup](https://workos.com/docs/authkit/invite-only-signup) under **Authentication → Sign up**. Keep email verification enabled. The dashboard team and the game roster are separate.
4. The next coordinated `npm run convex:dev` applies the [development config](../convex.json). Check **Applications → Redirects** in WorkOS. The Node callback is `http://localhost:3000/callback` and the homepage after sign-out is `http://localhost:3000`. Set **Initiate login URI** to `http://localhost:3000/login` and confirm the sign-out URI points to the homepage. These addresses require the browser to reach Apogee on its own port 3000, for example through port forwarding.

## Sign in as the first pilot

Run `npm run build` then `npm run dev:hosted` to test a coordinated deployment. This runs the private server on loopback using the dev deployment's public URL and WorkOS client ID. The WorkOS API key stays in Convex. For a separate host, configure `WORKOS_CLIENT_ID`, `CONVEX_URL` and the HTTPS `APOGEE_ORIGIN` and run `npm start` behind a proxy that preserves the original Host header. Register the corresponding redirects first. Only the Vite game servers (`npm run dev` and `npm run preview`) allow play without an account. Use them on trusted networks only.

1. Check `npm run convex:status` for the player functions on dev. Leave public signup disabled. Opening the homepage should offer **Sign in**. A request to `/account` without a session should return HTTP 401.
2. With the owner's authorization, invite their player email in **WorkOS → Users → Invites**. This is a real application invitation. Accept it in a browser that can reach the callback and verify the address. Expect admission to be denied until the next step.
3. Find that verified user in the same WorkOS environment. Set the Convex dev environment variable `APOGEE_OWNER_ID` to their exact `user_…` ID. Use the application user ID, never a team member ID or an email. When unset, nobody can join. The first verified sign-in for this ID creates the administrator record. Repeating it preserves the Apogee ID, role and name.
4. Sign in, create a system and open **Pilot menu → Account & preferences**. Change the display name and interface theme, close the panel and play the selected system. Use the pilot menu to change the theme in place. Leave the system, sign out and confirm the private page and fleet connection no longer work in that session.
5. Restart the Node server. Sign in from a separate browser profile or device and compare the display name and Convex player ID. Expect one matching row. Sync a Personal flight in Mission control and check that the other device opens it paused.

### Manage users

After the first admin signs in, open **Solar systems → Admin** (`/admin`). The directory lists each user’s display name, verified email when available, role and count of owned solar systems. Joining another pilot’s system leaves that count unchanged. Existing accounts get their email on the next verified sign-in. Only admins can query this data or send invitations.

Keep public signup disabled. Configure the [WorkOS invitation flow](https://workos.com/docs/authkit/invitations) to use the hosted app’s `/login` endpoint for user invitations. It forwards the invitation token to AuthKit. Convex uses the existing `WORKOS_API_KEY` to send an application invitation valid for seven days. The disposable demo has no key and disables email delivery.

Use **Invite a user** to send a real email. The recipient must use that same address. Convex verifies the WorkOS account, email and accepted invitation before admitting a new player. A single transaction consumes the invitation and binds access to the WorkOS user ID. Ordinary sign-ins then use that ID, even if the verified email changes. Invitations grant the player role. Pending invitations show their expiry date and can be sent again after expiry.

### Personal visits and Shared systems

Use the same randomly generated secret for `APOGEE_ROOM_KEY` in Convex and the Node process. Keep it out of browser configuration. With the key configured, the picker offers Personal and Shared in both Career and Sandbox. Without it, new systems are Personal with join requests off. Route `/host-flight` WebSocket upgrades to the process serving the login. For manually provisioned guests, Convex also accepts a comma-separated list of approved WorkOS user IDs in `APOGEE_GUEST_IDS`. Players who joined by invitation have independent access. Each pilot can copy their friend code from the pilot menu. The other pilot uses **Friends → Add friend**. Verify the name and accept the request before flying together.

The disposable hosted test uses generated credentials and two synthetic accounts. In Personal, check that approval moves the active run to the server, disabling requests leaves the guest connected and the browser can take back both ships after a guest disconnects mid-burn. The [browser test](../tests/hosted-snapshots.ts) deliberately breaks a comparison in each direction. Verify that the current simulation continues and that the next attempt succeeds without reloading. In Shared, use **Friends → … → Join** while the creator is offline. Check that removing a friend prevents a new connection.

Test a server restart by closing the host tab, waiting for the final save, restarting Node, signing in again and opening the system. A process crash can lose changes since the most recent confirmed revision. Wait for an abandoned 30-second lease to expire before retrying. Back up both the deployment data and storage objects.

Hosted sessions last up to eight hours and live in one server process. A restart requires signing in again. Run `npm run ci` to build and check both the game and the hosted app. These tests use synthetic identities and send no invitations.

## Maintain the T3 connection

The [adapter](../scripts/convex.ts) uses the official Convex CLI because [Convex issue #545](https://github.com/get-convex/convex-backend/issues/545) prevents the bundled MCP server from using a scoped deploy key. Recheck that issue on upgrades. The adapter exposes no deployment or environment management tools.

T3 starts a separate copy so the server survives worktree removal and dependency reinstalls. To refresh it from a reviewed checkout on this machine, use the commands below.

```sh
target="$HOME/.local/share/apogee/convex-mcp"
mkdir -p "$target/scripts"
cp package.json package-lock.json "$target/"
cp scripts/convex.ts "$target/scripts/"
npm ci --ignore-scripts --prefix "$target"
```

The Apogee project server runs Node 24 with three arguments, the installed `scripts/convex.ts` path, `mcp` and the absolute path to the main checkout's `.env.local`. Update the project command if the Node installation moves. Start a new session and check `status` after changes.

## Developer access

Before deploying over a build that used the optional `players.isDeveloper` field, check the player rows. If any contain that field, unset only the obsolete field under the previous schema before deploying. Preserve the rows, roles and systems. The new schema has no separate developer flag.

The existing `admin` role grants access to both user management and the developer option. The initial owner receives this role on first sign-in. Users cannot edit their role in the game.

The creation mutation accepts `developerMode` only for an admin creating a Sandbox. The choice belongs to that system for its lifetime. Removing access prevents the owner from reopening a developer system or uploading developer saves. Keep the system and its files intact. Grant access again to reopen it. The server checks the room owner at acquisition and on heartbeats. Never grant a guest tuning rights based on their seat’s warp controls.

Pre-launch saves made with debug physics before developer Sandboxes existed may fail validation in ordinary systems, including local saves. Leave those records intact. The loader does not convert them or grant access based on saved settings.
