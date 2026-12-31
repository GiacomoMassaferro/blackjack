import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Proxy condiviso per instradare HTTP polling e WebSocket Socket.io verso il server Node locale
const serverTarget = process.env.VITE_SERVER_URL || `http://127.0.0.1:${process.env.PORT || 3001}`
const socketProxy = {
  '/socket.io': {
    target: serverTarget,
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
