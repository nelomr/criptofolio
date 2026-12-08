import { defineConfig } from 'vitest/config'
import vue from '@vitejs/plugin-vue'
import tailwindcss from '@tailwindcss/vite'
import { fileURLToPath, URL } from 'node:url'
import { copyFileSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'
import type { Plugin } from 'vite'

import { compression } from 'vite-plugin-compression2'
import { ViteImageOptimizer } from 'vite-plugin-image-optimizer'

/**
 * Static demo SPA fallback: GitHub Pages serves `404.html` for unknown paths,
 * so a byte-identical copy of `index.html` lets Vue Router resolve deep links
 * (path, `?query`, `#hash`) without any redirect script. Demo builds only.
 */
function spaFallback404(): Plugin {
  let outDir = 'dist'
  return {
    name: 'criptofolio:spa-fallback-404',
    apply: 'build',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir)
    },
    closeBundle() {
      if (process.env.VITE_DEMO_MODE === 'true') {
        const index = resolve(outDir, 'index.html')
        if (existsSync(index)) copyFileSync(index, resolve(outDir, '404.html'))
      }
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  // Subpath hosting (e.g. GitHub Pages under /criptofolio/); defaults to root.
  base: process.env.VITE_BASE_PATH || '/',
  plugins: [
    vue(),
    tailwindcss(),
    // Compress all assets to .gz and .br during build
    compression({ exclude: [/\.(br)$/, /\.(gz)$/] }),
    // @ts-expect-error - ViteCompressionPluginOption missing algorithm in some versions
    compression({ algorithm: 'brotliCompress', exclude: [/\.(br)$/, /\.(gz)$/] }),
    // Automatically optimize and minify SVGs, PNGs, etc.
    ViteImageOptimizer({
      svg: {
        multipass: true,
      },
    }),
    spaFallback404(),
  ],
  test: {
    name: '@criptofolio/frontend',
    environment: 'happy-dom',
    include: ['src/**/*.{test,spec}.ts'],
    globals: true,
  },
  build: {
    target: 'esnext', // Use modern JS syntax, reducing unnecessary polyfills
    chunkSizeWarningLimit: 1500,
    rollupOptions: {
      onwarn(warning, warn) {
        // Ignore harmless third-party library warnings (upstream bug in @vueuse with Rolldown)
        if (warning.code === 'INVALID_ANNOTATION' && warning.message.includes('#__PURE__')) return
        warn(warning)
      },
      output: {
        // Professional chunking strategy: Separate heavy dependencies into their own chunks.
        // This prevents a single index.js from exceeding 500kb and improves browser caching.
        manualChunks(id) {
          if (id.includes('node_modules/vue') || id.includes('node_modules/pinia') || id.includes('node_modules/vue-router')) return 'vue-vendor';
          if (id.includes('node_modules/radix-vue') || id.includes('node_modules/reka-ui') || id.includes('node_modules/lucide-vue-next') || id.includes('node_modules/vue-sonner')) return 'ui-vendor';
          if (id.includes('node_modules/@tanstack')) return 'tanstack-vendor';
          if (id.includes('node_modules/lightweight-charts') || id.includes('node_modules/chart.js') || id.includes('node_modules/vue-chartjs')) return 'chart-vendor';
          if (id.includes('node_modules/zod') || id.includes('node_modules/@vueuse') || id.includes('node_modules/clsx') || id.includes('node_modules/tailwind-merge')) return 'utils-vendor';
        }
      }
    }
  },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url))
    }
  }
})
