import { svelte } from '@sveltejs/vite-plugin-svelte'
import { defineConfig } from 'vite'

// Separate entry keeps the offline game self-contained, without shared chunks.
export default defineConfig({
  root: 'src/systems',
  publicDir: false,
  base: '/systems/',
  plugins: [svelte()],
  build: { outDir: '../../dist/systems', emptyOutDir: true },
})
