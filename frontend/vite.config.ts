import { defineConfig } from 'vite'
import tailwindcss from '@tailwindcss/vite'

// Конфигурация Vite для Frontend.
// Использует плагин Tailwind CSS v4 и dev-server proxy на Backend для /api/.
export default defineConfig({
  plugins: [tailwindcss()],
  server: {
    port: 5173,
    proxy: {
      // При разработке все запросы на /api/* проксируются на локальный Backend
      // (опубликован на 127.0.0.1:8001 в docker-compose.yml).
      // В production Nginx сам проксирует /api/ на backend:8000.
      '/api': {
        target: 'http://localhost:8001',
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
})
