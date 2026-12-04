import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { resolve } from 'node:path'
import { readFileSync } from 'node:fs'
import manifest from './manifest.json' with { type: 'json' }
import { APP_VERSION, EXTENSION_VERSION } from './src/lib/version.ts'

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    {
      name: 'extension-manifest',
      generateBundle() {
        // 发行包保留项目署名和许可，不依赖用户同时下载源码。
        this.emitFile({
          type: 'asset',
          fileName: 'LICENSE',
          source: readFileSync(new URL('../LICENSE', import.meta.url), 'utf8'),
        })
        // 构建清单时注入版本，避免与界面、服务端分别维护。
        this.emitFile({
          type: 'asset',
          fileName: 'manifest.json',
          source:
            JSON.stringify(
              { ...manifest, version: EXTENSION_VERSION, version_name: APP_VERSION },
              null,
              2,
            ) + '\n',
        })
      },
    },
  ],
  resolve: { alias: { '@': resolve(import.meta.dirname, 'src') } },
  build: {
    target: 'chrome116',
    outDir: '../dist/extension',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        options: resolve(import.meta.dirname, 'options.html'),
        popup: resolve(import.meta.dirname, 'popup.html'),
        background: resolve(import.meta.dirname, 'src/background.ts'),
      },
      output: {
        entryFileNames: (chunk) =>
          chunk.name === 'background' ? 'background.js' : 'assets/[name]-[hash].js',
      },
    },
  },
  test: { include: ['src/**/*.test.ts'] },
})
