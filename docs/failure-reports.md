# Failure reports

Hosted play can report failures to three [Sentry](https://sentry.io) projects. Reporting is off until the server has all the settings below. The offline file, `npm run dev`, the demo and the automated tests never contact Sentry.

| Project          | What it receives                                                                                              |
| ---------------- | ------------------------------------------------------------------------------------------------------------- |
| `apogee-browser` | Uncaught game and account page errors, a lost WebGL context and an unreadable reply when a system opens       |
| `apogee-server`  | Failed requests, sign-in renewal, malformed fleet messages and crashes                                        |
| `apogee-convex`  | Failed Convex calls under the function's name, from whichever side called it. Node reports its own calls once |

## Turn it on

| Setting                                                           | Value                                      |
| ----------------------------------------------------------------- | ------------------------------------------ |
| `SENTRY_BROWSER_DSN`, `SENTRY_SERVER_DSN` and `SENTRY_CONVEX_DSN` | Each project's **Client Keys (DSN)** value |
| `APOGEE_RELEASE`                                                  | The deployed tag, such as `v1.0.0`         |
| `APOGEE_ENVIRONMENT`                                              | A name such as `production`                |

Set all five or no DSNs. The server refuses to start with a partial set. `npm run dev:hosted` reads the DSNs from the main checkout's `.env.local` and fills in the current commit and `development`.

A DSN can only submit events. The server gives signed-in pages the browser and Convex ones. The browser downloads the Sentry code after its first failure.

## What a report contains

[One function](../src/hosted/report.ts) builds every outgoing event from a short list: the error type, stack positions, operation name, release and environment. It adds an error code, HTTP status or Convex request ID when one exists and has the expected shape.

Error messages are dropped because they can quote arguments or saves. Accounts, cookies, URLs, invitation links, function arguments, saves and flight logs are never collected. Sentry is told not to record IP addresses or look up a location from them. Traces, session replay, breadcrumbs and logs are off.

## Stay within the free plan

Sentry's free plan [includes 5,000 errors](https://sentry.io/pricing/) a month and drops the rest. Each distinct failure is reported once a day.

| Source                                         | Daily cap | Most in 30 days |
| ---------------------------------------------- | --------- | --------------- |
| 20 players, one browser each                   | 5 each    | 3,000           |
| One server process, including its Convex calls | 50        | 1,500           |
| **Total across the three projects**            |           | **4,500**       |

Without the caps, 20 players checking in every five seconds during an outage would use the month's quota in about 21 minutes. A player who uses several browsers or clears site data gets a new allowance. So does a restarted server. Use Sentry to find failures and not to count them.

Check **Settings → Subscription** after the trial ends. Expect the Developer plan, no payment method and no pay-as-you-go budget.

## Read a stack trace

Hosted files are minified. Check out the reported release, run `npm ci` and pass the file, line and column of one or more frames.

```sh
npm run stack -- /assets/index-CwDodmSG.js:4933:26653
```

## What only the Convex dashboard shows

Look under **Logs** in the Convex dashboard for these cases:

- The message and stack inside a failed function. Search for the report's `request` tag.
- Failures with no Apogee caller, such as commands run from the CLI or dashboard.
- Automatic retries and warnings for calls that still succeeded.
- Calls that returned `null` or `false` because access was denied. These are normal answers and are not reported.

Reports can also be lost when the browser is offline, when an extension blocks Sentry or when the game's main script fails to download.

## Check it

`npm run test:reports` breaks the built game in Chrome against a local stand-in for Sentry. It covers a reconnect loop, an error that keeps repeating and a lost WebGL context. It repeats them with reporting disabled, over quota, hanging and disconnected, and checks that saves continue. The [backend tests](../tests/reports.backend.spec.ts) compare a flight's final state in each case.

To send the same synthetic failures to the real projects, set the five settings in your shell and run `node tests/reports.ts --live`.
