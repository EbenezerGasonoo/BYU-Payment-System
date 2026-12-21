import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import fs from 'node:fs'
import path from 'node:path'

// The admin installs on phones as its own app. iPhone fixes an app's start page and name from the
// page's HTML as the server sends it, before any script runs, so the build writes an admin.html with
// the admin's manifest and name built in. vercel.json serves it for /admin and /admin/*.
function adminAppPage() {
  let outDir = 'dist'
  return {
    name: 'knektpay-admin-app-page',
    apply: 'build',
    configResolved(config) { outDir = path.resolve(config.root, config.build.outDir) },
    closeBundle() {
      const html = fs.readFileSync(path.join(outDir, 'index.html'), 'utf8')
      const swaps = [
        ['<link rel="manifest" href="/manifest.json" />', '<link rel="manifest" href="/admin.webmanifest" />'],
        ['<meta name="apple-mobile-web-app-title" content="Knektpay" />', '<meta name="apple-mobile-web-app-title" content="KP Admin" />'],
        ['<meta name="theme-color" content="#0b4f3a" />', '<meta name="theme-color" content="#08382a" />']
      ]
      let admin = html
      for (const [from, to] of swaps) {
        if (!admin.includes(from)) throw new Error(`admin.html: could not find ${from} in index.html`)
        admin = admin.replace(from, to)
      }
      admin = admin.replace(/<title>[^<]*<\/title>/, '<title>KP Admin</title>')
      fs.writeFileSync(path.join(outDir, 'admin.html'), admin)
    }
  }
}

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react(), adminAppPage()],
  server: {
    host: true, // Listen on all addresses
    port: 5173,
    strictPort: false,
    // Allow all hosts for tunneling (ngrok, localtunnel, etc.)
    allowedHosts: [
      '.ngrok-free.app',
      '.ngrok.io',
      '.loca.lt',
      'localhost',
      '192.168.100.9'
    ],
    proxy: {
      '/api': {
        target: 'http://localhost:3000',
        changeOrigin: true
      }
    },
    // Disable caching in dev
    headers: {
      'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
      'Pragma': 'no-cache',
      'Expires': '0'
    }
  },
  build: {
    // Add hash to filenames for cache busting
    rollupOptions: {
      output: {
        entryFileNames: 'assets/[name].[hash].js',
        chunkFileNames: 'assets/[name].[hash].js',
        assetFileNames: 'assets/[name].[hash].[ext]'
      }
    }
  }
})

