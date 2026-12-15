import { serveFleet } from './server/fleet.js'

function multiplayer({ httpServer }) {
  if (httpServer) serveFleet(httpServer)
}

export default {
  plugins: [
    { name: 'apogee-fleet', configureServer: multiplayer, configurePreviewServer: multiplayer },
    {
      name: 'apogee-startup',
      apply: 'build',
      // Vite hoists the entry into the head. Keep the splash ahead of the
      // render-blocking stylesheet and the standalone build's inline assets.
      transformIndexHtml(html) {
        const entry = []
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
}
