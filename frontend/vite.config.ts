import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const BACKEND = process.env.SHANTA_BACKEND ?? 'http://localhost:8010'

export default defineConfig(({ command, mode }) => {
  // Production builds talk to a separately hosted backend (Vercel can't hold WebSockets).
  // Mock mode is dev-only (api/config.ts), so a prod bundle without VITE_API_URL would hit the
  // static host and get index.html back. Escape hatch for a same-origin deploy: SHANTA_SAME_ORIGIN=1.
  if (command === 'build' && mode === 'production') {
    const env = loadEnv(mode, process.cwd(), 'VITE_')
    const apiUrl = (process.env.VITE_API_URL ?? env.VITE_API_URL ?? '').trim()
    if (!apiUrl && process.env.SHANTA_SAME_ORIGIN !== '1') {
      throw new Error(
        'VITE_API_URL is empty: set it to the backend origin (e.g. https://api.example.com) ' +
          'or SHANTA_SAME_ORIGIN=1 if the backend serves this frontend itself.',
      )
    }
  }

  return {
    plugins: [react(), tailwindcss()],
    server: {
      host: true,
      proxy: {
        '/api': { target: BACKEND, changeOrigin: true },
        '/ws': { target: BACKEND, ws: true, changeOrigin: true },
      },
    },
    build: {
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              { name: 'react', test: /[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/, priority: 2 },
              { name: 'motion', test: /[\\/]node_modules[\\/](motion|framer-motion|motion-dom|motion-utils)[\\/]/, priority: 1 },
            ],
          },
        },
      },
    },
  }
})
