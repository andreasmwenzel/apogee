# Releases

**A version tag prepares a draft. A maintainer publishes it.** The tag is the release version. The npm package is internal and its version does not control releases. No workflow deploys Convex, changes WorkOS or updates a running game server.

## Before tagging

Merge the change into `main` and check that CI is green. For a local rehearsal, use Node 24, Chrome and tar in a clean checkout. Run `npm ci` and `npm run ci:release`. This runs CI, the full flight and assembly browser suites, packaging and an install test of the archive. The files stay under `releases/`.

## Prepare a release

Choose an unused version. For example, to release the latest commit on `origin/main` as `v1.0.0`, run these commands from a maintainer checkout.

```sh
git fetch origin --tags
git tag -a v1.0.0 origin/main -m "Apogee v1.0.0"
git push origin refs/tags/v1.0.0
```

Open **Actions → Draft release**. Only a tag of the form `vMAJOR.MINOR.PATCH` on a commit reachable from `main` can pass. The read-only job runs the same rehearsal as above. A separate job verifies the checksums and tag, then [creates a draft](https://cli.github.com/manual/gh_release_create) with generated notes. Only this job has repository write permission.

## Review and publish

Open **Releases**, edit the draft and check the commit and three attachments. Summarize player-visible changes, save compatibility and any migrations. Verify the downloads with `sha256sum -c SHA256SUMS` in their directory. Open the HTML in an isolated profile without network access. Select **Publish release** when ready.

| File                   | Purpose                                                                            |
| ---------------------- | ---------------------------------------------------------------------------------- |
| `Apogee.html`          | Double-click to play offline. Progress stays in the browser.                       |
| `apogee-hosted.tar.gz` | Built game and SvelteKit app, Node server, Convex functions, lockfile and notices. |
| `SHA256SUMS`           | SHA-256 digests of both downloads.                                                 |

For a transient failure, rerun the failed jobs on the same tag. If a draft already exists, inspect it and its attachments before retrying. For a code fix, merge the correction and use a new tag. Keep published tags and the Classic archive intact.

## Hosted installations

Extract into a fresh directory and use Node 24 with `npm ci --omit=dev`. The archive includes the compiled browser assets. Only the Node server needs installed runtime dependencies. Configure `APOGEE_ORIGIN`, `CONVEX_URL` and `WORKOS_CLIENT_ID` as described in the [hosted setup guide](https://github.com/andreasmwenzel/apogee/blob/main/docs/convex.md). Run `npm start` behind the configured HTTPS proxy. The server requires the WorkOS client ID and Convex URL at startup. Set `HOST` and `PORT` to override the default `127.0.0.1:3000` listener. To receive [failure reports](https://github.com/andreasmwenzel/apogee/blob/main/docs/failure-reports.md), also set the Sentry DSNs, `APOGEE_ENVIRONMENT` and the deployed tag as `APOGEE_RELEASE`.

Coordinate any Convex schema or function rollout from the matching source tag separately. Back up data and check backward compatibility first. Keep the previous archive and configuration for rollback. Reverting the Node service leaves the database unchanged.
