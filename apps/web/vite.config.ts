import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

const allowedHosts = (process.env.VITE_ALLOWED_HOSTS ?? 'nas.vhhg.pub')
  .split(',')
  .map((host) => host.trim())
  .filter(Boolean)

export default defineConfig({
  plugins: [vue()],
  root: 'apps/web',
  server: {
    port: 5173,
    allowedHosts,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:4000',
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
})
