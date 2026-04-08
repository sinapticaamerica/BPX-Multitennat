import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: { '@': path.resolve(__dirname, './src') }
  },
  // JsSIP usa process.env internamente
  define: {
    global: 'globalThis',
    'process.env': {}
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:3000',
        changeOrigin: true
      },
      '/ws': {
        target: 'ws://localhost:3000',
        ws: true
      },
      // WebSocket SIP — Asterisk ARI WebSocket transport
      '/ws-sip': {
        target: 'ws://localhost:8088',
        ws: true,
        rewrite: path => path.replace(/^\/ws-sip/, '/ws')
      }
    }
  }
})
