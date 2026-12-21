import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Proxy condiviso per instradare HTTP polling e WebSocket Socket.io verso il server Node locale
const socketProxy = {
  '/socket.io': {
    target: 'http://127.0.0.1:3001',
    ws: true,
    changeOrigin: true,
  },
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    host: true,
    proxy: socketProxy,
  },
  preview: {
    host: true,
    proxy: socketProxy,
  },
})
