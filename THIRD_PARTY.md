# Third-party notices

Apogee uses the following components under their own licenses. The [lockfile](package-lock.json) records the installed versions and transitive dependencies.

| Component                                                                                                                                                            | Use                                    | License                                              |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- | ---------------------------------------------------- |
| [Three.js](https://github.com/mrdoob/three.js)                                                                                                                       | 3D scenes and geometry                 | MIT                                                  |
| [Preact](https://github.com/preactjs/preact)                                                                                                                         | User interface                         | MIT                                                  |
| [Svelte](https://github.com/sveltejs/svelte)                                                                                                                         | Hosted solar system picker             | MIT                                                  |
| [Convex](https://github.com/get-convex/convex-js)                                                                                                                    | Reactive database client and functions | Apache-2.0                                           |
| [WorkOS](https://github.com/workos/workos-node)                                                                                                                      | Hosted sign-in                         | MIT                                                  |
| [Lucide](https://lucide.dev/)                                                                                                                                        | Interface icons                        | ISC, with MIT notices for icons derived from Feather |
| [Inter Tight](https://fontsource.org/fonts/inter-tight), [Orbitron](https://fontsource.org/fonts/orbitron) and [Space Mono](https://fontsource.org/fonts/space-mono) | Fonts packaged by Fontsource           | SIL Open Font License 1.1                            |
| [Valibot](https://valibot.dev/)                                                                                                                                      | Checkpoint validation                  | MIT                                                  |
| [sirv](https://github.com/lukeed/sirv)                                                                                                                               | Static file server                     | MIT                                                  |
| [ws](https://github.com/websockets/ws)                                                                                                                               | Multiplayer relay                      | MIT                                                  |

Run `npm ci` and `npm run build` to collect the browser dependencies’ copyright and license texts from the installed packages. Keep `dist/LICENSES.txt` with the web build. The offline HTML embeds the notices for the libraries it ships. When sharing a build, make the corresponding source available under the [project license](LICENSE).

The local subscription experiment uses [SvelteKit and adapter-static](https://github.com/sveltejs/kit) under MIT and [convex-svelte](https://github.com/get-convex/convex-svelte) under Apache-2.0.

Development tools include [Vitest, its V8 coverage provider and Playwright adapter](https://github.com/vitest-dev/vitest), [Svelte Check](https://github.com/sveltejs/language-tools) and the [Svelte Vite plugin](https://github.com/sveltejs/vite-plugin-svelte) under MIT, plus [convex-test](https://github.com/get-convex/convex-test) and [TypeScript](https://github.com/microsoft/TypeScript) under Apache-2.0.

The [Surveyor and Meridian concept generators](art/README.md) are original Apogee work under [GPL-3.0-only](LICENSE).

The [Classic archive](https://github.com/andreasmwenzel/apogee/releases/tag/classic) has its own accompanying notices.
