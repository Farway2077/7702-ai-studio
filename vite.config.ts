import { defineConfig, loadEnv, type ViteDevServer } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { getProxyConfig, handleProxyRequest, isProxyRequest, type ProxyConfig } from './proxy.mjs'

function proxyMiddleware(server: ViteDevServer, proxyConfig: ProxyConfig) {
  server.middlewares.use(async (req, res, next) => {
    if (!isProxyRequest(req)) return next()
    await handleProxyRequest(req, res, proxyConfig)
  })
}

export default defineConfig(({ mode }) => {
  const env = { ...process.env, ...loadEnv(mode, process.cwd(), '') }
  const proxyConfig = getProxyConfig(env)

  return {
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'cors-proxy',
        configureServer: (server) => proxyMiddleware(server, proxyConfig),
      },
    ],
  }
})
