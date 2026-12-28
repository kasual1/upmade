import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { chatEndpoint } from './vite-chat-endpoint'

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  // The generative UI page sends its prompts to /api/chat.
  plugins: [react(), chatEndpoint(mode)],
  server: {
    port: 5180,
  },
  build: {
    chunkSizeWarningLimit: 5000,
  },
}))
