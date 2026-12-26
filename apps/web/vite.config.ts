import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import viteReact from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  server: {
    port: 3200,
    proxy: {
      // Same-origin in production (Caddy splits /api -> api). In dev Vite
      // forwards /api to the local API keeping the Host header intact.
      '/api': { target: 'http://127.0.0.1:3201', changeOrigin: false },
      '/dav': { target: 'http://127.0.0.1:3201', changeOrigin: false },
    },
  },
  resolve: { tsconfigPaths: true },
  plugins: [tanstackStart(), viteReact()],
})
