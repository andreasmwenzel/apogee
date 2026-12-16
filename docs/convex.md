# Convex development

Use Node 24 and `npm ci`. Claude and Codex use the same commands from the checkout root. The CLI and its docs in `node_modules/convex/docs/` match the lockfile.

| Command                 | Target                   | What happens                                                     |
| ----------------------- | ------------------------ | ---------------------------------------------------------------- |
| `npm run test:convex`   | Temporary local database | Generate types, typecheck functions and run an internal query    |
| `npm run convex:status` | Shared hosted dev        | Show the deployment URL and function signatures                  |
| `npm run convex:dev`    | Shared hosted dev        | Push this checkout's functions immediately and watch for changes |

## Work in parallel

Use `npm run test:convex` after changing Convex code. Each run copies the functions to a temporary project, runs a fresh local backend and removes the project. It checks that only the designated verified owner can be provisioned, concurrent migrations agree and a renamed pilot survives a restart. The first run downloads a backend binary. No account or deploy key is required. Keep the smoke query in `tests/` so it stays out of hosted builds.

Keep `npm run check` independent of hosted services. Use synthetic players, a fake identity provider and temporary storage for automated tests. Keep the standalone game playable offline.

## Try the Svelte solar system picker

Run `npm run demo:systems` to build the game and start a loopback demo with an isolated Convex database and a synthetic pilot. Open the printed **login URL** in two separate browser profiles. Choose **Solar systems**. Create a Career system in one window, create a Sandbox system in the other and switch between them. Both windows should show the same selection and UTC timestamps. Ctrl+C ends the demo and discards its database.

The demo generates a temporary key pair and changes only the disposable project's JWT verification key. The normal hosted server keeps using WorkOS. After a coordinated dev push, use `npm run start:hosted` and choose **Solar systems** from the pilot account. The selection belongs to the pilot. **Play Apogee** still opens the browser's local saves. Nothing in the picker advances a clock or imports a ship.

The [Svelte screen](../src/systems/Picker.svelte) reads a same-origin event stream. [Node](../server/systems.ts) shares one authenticated Convex subscription across tabs in a session. Each event carries a random view ID so a stale tab cannot submit changes under a different login. The [Convex functions](../convex/systems.ts) determine the owner from the authenticated identity and check every selection. WorkOS tokens remain on the server.

After building, `npm run test:systems` runs the isolated Convex checks and a two-profile Chrome test with signed synthetic identities. `npm run test:accounts` also checks switching pilots and rejecting a stale form with a test double. Run the local Convex commands one at a time.

## Try the direct SvelteKit subscription

Run `npm run demo:direct` and open the printed loopback URL in two windows on this machine. Choose **Pilot** in both. Create a solar system in each window and switch the selection. Each window should show the same list and a single check mark. Sign out of one and choose **Visitor** to verify that the list disappears. Ctrl+C discards the database.

The [static SPA](../experiments/direct/src/routes/+page.svelte) uses `convex-svelte` to subscribe to `systems:list`. The browser sends mutations directly to Convex. The list and selection come entirely from the subscription. The [local fixture](../tests/direct-fixture.ts) serves the build, a deployment URL and synthetic tokens. Never deploy the fixture. The hosted WorkOS flow and offline game are unchanged.

`npm run test:direct` builds the SPA and runs the [Chrome test](../tests/direct.ts) against a disposable Convex deployment. It checks both directions of sync, a separate client's writes, token renewal, reconnecting after missed updates and switching accounts. The hosted CI job runs this test too.

### Keep Svelte updates small

- Read `useQuery` directly. Avoid copying the result into `$state` or synchronizing a second list with an effect.
- Key the list by the Convex document ID. Each [row](../experiments/direct/src/routes/SystemRow.svelte) derives the primitive fields it displays with `$derived`. A new result can replace every object while most field values stay the same.
- Keep draft input and submission state in the [form](../experiments/direct/src/routes/CreateSystem.svelte). Selecting a system should leave the form and unrelated rows alone.

The test observes DOM mutations in Chrome. Typing should update only the form, renewing a token should leave the picker alone and a pilot rename should touch only the heading. Changing selection locally or remotely should touch only the old and new rows. The draft and focus should survive both updates. This measures DOM changes. Convex still returns a catalog and Svelte can still check its rows. Keep high-frequency flight data out of this query.

## Share one development deployment

The CLI and T3 read `CONVEX_DEPLOY_KEY` from the main checkout's Git-ignored `.env.local`. Use a [development deploy key](https://docs.convex.dev/cli/deploy-key-types) starting with `dev:`. Keep the file owner-only (`chmod 600 .env.local`). Never paste keys into chat, copy them between worktrees or put them in browser variables. After rotation restart the MCP session and any CLI watcher.

In a fresh Claude or Codex session in the Apogee T3 project, call the `convex` server's `status` tool first. Confirm the dev URL. Use `tables` to list tables, `data` to read up to 50 recent rows and `run` to call a deployed function by name, such as `players:current`. Mutations and actions can change shared data and trigger external services.

Coordinate before running `npm run convex:dev`. Only one checkout should publish functions at a time. Stop the watcher with Ctrl+C before handing off. Other checkouts can keep running local tests.

## Set up managed AuthKit for development

1. In the Convex dashboard, open the **development** deployment and choose **Settings → Integrations → WorkOS Authentication**. A team admin creates the [Convex-managed WorkOS team](https://docs.convex.dev/auth/authkit). If your email already belongs to a WorkOS team, add and verify an unused address or supported email alias in your [Convex profile](https://dashboard.convex.dev/profile) and select it in the integration. Leave the other team intact.
2. Provision the development environment for this deployment. Confirm that Convex lists `WORKOS_CLIENT_ID` and `WORKOS_API_KEY` in its environment variables. Keep the API key server-side. The scoped deploy key cannot create the team.
3. Open the linked WorkOS dashboard and [disable public signup](https://workos.com/docs/authkit/invite-only-signup) under **Authentication → Sign up**. Keep email verification enabled. The dashboard team and the game roster are separate.
4. The next coordinated `npm run convex:dev` applies the [development config](../convex.json). Check **Applications → Redirects** in WorkOS. The planned Node callback is `http://localhost:3000/callback` and the homepage after sign-out is `http://localhost:3000`. Set **Initiate login URI** to `http://localhost:3000/login` and confirm the sign-out URI points to the homepage. These addresses require the browser to reach Apogee on its own port 3000, for example through port forwarding.

## Sign in as the first pilot

Use `npm run build` then `npm run start:hosted` from the checkout with the account feature. This runs the private server on loopback using the dev deployment's public URL and WorkOS client ID. The WorkOS API key stays in Convex. For a separate host, configure `WORKOS_CLIENT_ID`, `CONVEX_URL` and the HTTPS `APOGEE_ORIGIN` and run `node server/start-hosted.ts` behind a proxy that preserves the original Host header. Register the corresponding redirects first. The regular `npm start` and Vite server still allow local play without signing in. Keep them private.

1. Check `npm run convex:status` for the player functions on dev. Leave public signup disabled. Opening the homepage should offer **Sign in**. A request to `/account` without a session should return HTTP 401.
2. With the owner's authorization, invite their player email in **WorkOS → Users → Invites**. This is a real application invitation. Accept it in a browser that can reach the callback and verify the address. Expect admission to be denied until the next step.
3. Find that verified user in the same WorkOS environment. Set the Convex dev environment variable `APOGEE_OWNER_ID` to their exact `user_…` ID. Use the application user ID, never a team member ID or an email. When unset, nobody can join. The first verified sign-in for this ID creates the administrator record. Repeating it preserves the Apogee ID, role and name.
4. Sign in and change the display name, then select **Play Apogee**. Use **Settings → Pilot account and sign out** to return. Sign out and confirm the private page and fleet connection no longer work in that session.
5. Restart the Node server. Sign in from a separate browser profile or device and compare the display name and Convex player ID. Expect one matching row. Progress and craft still live in browser storage until the save tasks land.

Hosted sessions last up to eight hours and live in one server process. A restart requires signing in again. Use `npm run check`, `npm run test:convex` and, after building, `npm run test:accounts` for the automated checks. These tests use synthetic identities and send no invitations.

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
