import { defineConfig, type ViteDevServer } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { handleProxyRequest, isProxyRequest } from './proxy.mjs'

function proxyMiddleware(server: ViteDevServer) {
  server.middlewares.use(async (req, res, next) => {
    if (!isProxyRequest(req)) return next()
    await handleProxyRequest(req, res)
  })
}

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    {
      name: 'cors-proxy',
      configureServer: proxyMiddleware,
    },
  ],
})
