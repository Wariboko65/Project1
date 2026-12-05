import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  base: './',
  server: {
    // `npm run dev` + `npm run dev:server`: live game traffic goes to the game server.
    proxy: { '/ws': { target: 'ws://localhost:8787', ws: true } },
  },
})
