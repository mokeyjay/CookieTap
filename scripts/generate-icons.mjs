import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

const require = createRequire(new URL('../extension/package.json', import.meta.url))
const { createElement } = require('react')
const { renderToStaticMarkup } = require('react-dom/server')
const { Cookie } = require('lucide-react')
const { chromium } = require('@playwright/test')
const folder = fileURLToPath(new URL('../extension/public', import.meta.url))
const browser = await chromium.launch({ channel: 'chromium', headless: true })
try {
  const page = await browser.newPage({ deviceScaleFactor: 1 })
  for (const size of [16, 32, 48, 128]) {
    // Chrome 清单要求 PNG，直接栅格化组件库图标，不维护手绘图形。
    const svg = renderToStaticMarkup(createElement(Cookie, { size, color: '#171717' }))
    await page.setViewportSize({ width: size, height: size })
    await page.setContent(`<style>body{margin:0}svg{display:block}</style>${svg}`)
    await page.screenshot({ path: join(folder, `icon${size}.png`), omitBackground: true })
  }
} finally {
  await browser.close()
}
console.log('扩展 PNG 图标已由 Lucide Cookie 组件生成。')
