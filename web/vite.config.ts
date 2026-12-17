import adapter from '@sveltejs/adapter-static'
import { sveltekit } from '@sveltejs/kit/vite'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [
    sveltekit({
      inlineStyleThreshold: 50000,
      adapter: adapter({ pages: '../dist/web', assets: '../dist/web', fallback: 'systems.html' }),
    }),
  ],
})
