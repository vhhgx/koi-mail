import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import AutoImport from 'unplugin-auto-import/vite'
import Components from 'unplugin-vue-components/vite'
import { fileURLToPath, URL } from 'node:url'

const allowedHosts = (process.env.VITE_ALLOWED_HOSTS ?? 'localhost,127.0.0.1')
  .split(',')
  .map((host) => host.trim())
  .filter(Boolean)

const appRoot = fileURLToPath(new URL('./src', import.meta.url))

export default defineConfig({
  plugins: [
    {
      name: 'koi-font-cache-headers',
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          if (req.url && req.url.startsWith('/fonts/')) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
          }
          next()
        })
      },
    },
    vue(),
    AutoImport({
      imports: [
        'vue',
        'vue-router',
        {
          '@vueuse/core': [
            'useDark',
            'useDebounceFn',
            'useIntervalFn',
            'useToggle',
            'useVModel',
          ],
          'reka-ui': [
            'useForwardProps',
            'useForwardPropsEmits',
          ],
          '#nuxt-compat': [
            '$fetch',
            'refreshNuxtData',
            'useAsyncData',
            'useFetch',
            'useState',
          ],
          '~/composables/useAccounts': ['useAccounts'],
          '~/composables/useCompose': ['useCompose'],
          '~/composables/useDiagnostics': ['useDiagnostics'],
          '~/composables/useMailFormatters': [
            'escapeHtml',
            'formatAccountStatus',
            'formatAttachmentSize',
            'formatBackendMessage',
            'formatEmailDate',
            'formatSentStatus',
            'getErrorMessage',
          ],
          '~/composables/useMailbox': ['useMailbox', 'clearMailboxClientCache'],
          '~/composables/useMailSync': ['useMailSync'],
        },
      ],
      dts: 'src/auto-imports.d.ts',
      vueTemplate: true,
    }),
    Components({
      dirs: [fileURLToPath(new URL('./src/components', import.meta.url))],
      extensions: ['vue'],
      deep: true,
      dts: 'src/components.d.ts',
    }),
  ],
  root: 'apps/web',
  resolve: {
    alias: {
      '~': appRoot,
      '@': appRoot,
      '#imports': fileURLToPath(new URL('./src/nuxt-compat.ts', import.meta.url)),
      '#nuxt-compat': fileURLToPath(new URL('./src/nuxt-compat.ts', import.meta.url)),
    },
  },
  define: {
    'import.meta.client': 'true',
    'import.meta.server': 'false',
  },
  server: {
    host: '0.0.0.0',
    port: Number(process.env.VITE_PORT || 5173),
    allowedHosts: process.env.VITE_ALLOWED_HOSTS ? allowedHosts : true,
    proxy: {
      '/.well-known/orbit.json': { target: process.env.VITE_API_TARGET || 'http://127.0.0.1:4000', changeOrigin: true },
      '/api': {
        target: process.env.VITE_API_TARGET || 'http://127.0.0.1:4000',
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
  css: {
    postcss: fileURLToPath(new URL('../../postcss.config.js', import.meta.url)),
  },
})
