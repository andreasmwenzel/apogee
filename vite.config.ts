import { dataFile } from './server/archive.ts'
import { serveWorlds } from './server/worlds.ts'
import { defineConfig, transformWithOxc, type ViteDevServer, type PreviewServer } from 'vite'
import { readFile } from 'node:fs/promises'
import { serveFleet } from './server/fleet.ts'

function multiplayer({ httpServer }: ViteDevServer | PreviewServer) {
  if (httpServer) serveFleet(httpServer)
  if (httpServer) serveWorlds(httpServer, process.env.APOGEE_DB ?? dataFile('development.sqlite'))
}

export default defineConfig({
  plugins: [
    {
      name: 'apogee-splash',
      async transformIndexHtml(html) {
        // Run before the module download, even on slow connections or startup failure.
        const source = await readFile(new URL('./src/startup.ts', import.meta.url), 'utf8')
        const { code } = await transformWithOxc(source, 'startup.ts')
        return html.replace('<!-- startup-script -->', () => '<script>' + code + '</script>')
      },
    },
    { name: 'apogee-fleet', configureServer: multiplayer, configurePreviewServer: multiplayer },
    {
      name: 'apogee-startup',
      apply: 'build',
      // Vite hoists the entry into the head. Keep the splash ahead of the
      // render-blocking stylesheet and the standalone build's inline assets.
      transformIndexHtml(html) {
        const entry: string[] = []
        const page = html.replace(
          /<script type="module"[^>]*src="[^"]+"[^>]*><\/script>|<link rel="stylesheet"[^>]*>/g,
          (tag) => {
            entry.push(tag)
            return ''
          },
        )
        return page.replace('<header>', () => entry.join('\n') + '\n    <header>')
      },
    },
  ],
})
