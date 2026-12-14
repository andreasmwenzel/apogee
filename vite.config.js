import { serveFleet } from './server/fleet.js'

function multiplayer({ httpServer }) {
  if (httpServer) serveFleet(httpServer)
}

export default {
  plugins: [{ name: 'apogee-fleet', configureServer: multiplayer, configurePreviewServer: multiplayer }],
}
