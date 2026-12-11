import { createRequire } from 'node:module'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

const require = createRequire(new URL('../extension/package.json', import.meta.url))
const { chromium } = require('@playwright/test')
const folder = fileURLToPath(new URL('../extension/public', import.meta.url))
const docs = fileURLToPath(new URL('../docs/assets', import.meta.url))
const source = await readFile(new URL('../logo.png', import.meta.url))
const browser = await chromium.launch({ channel: 'chromium', headless: true })
try {
  const page = await browser.newPage()
  const images = await page.evaluate(async (base64) => {
    const image = new Image()
    image.src = `data:image/png;base64,${base64}`
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = image.width
    canvas.height = image.height
    const context = canvas.getContext('2d')
    context.drawImage(image, 0, 0)
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height)
    let left = canvas.width
    let top = canvas.height
    let right = -1
    let bottom = -1
    for (let y = 0; y < canvas.height; y++) {
      for (let x = 0; x < canvas.width; x++) {
        const alpha = (y * canvas.width + x) * 4 + 3
        // 原图透明区域含有低透明度杂点，导出时清理，根目录原图保持不变。
        if (pixels.data[alpha] <= 16) {
          pixels.data[alpha] = 0
          continue
        }
        left = Math.min(left, x)
        top = Math.min(top, y)
        right = Math.max(right, x)
        bottom = Math.max(bottom, y)
      }
    }
    if (right < left) throw new Error('logo.png 没有可见内容')
    context.putImageData(pixels, 0, 0)
    const width = right - left + 1
    const height = bottom - top + 1
    return [16, 32, 48, 128, 256, 512].map((size) => {
      const output = document.createElement('canvas')
      output.width = size
      output.height = size
      const target = output.getContext('2d')
      target.imageSmoothingEnabled = true
      target.imageSmoothingQuality = 'high'
      // 按可见内容居中，四周预留 4% 透明边距，避免工具栏和窄侧栏裁切。
      const scale = (size * 0.92) / Math.max(width, height)
      const w = width * scale
      const h = height * scale
      target.drawImage(canvas, left, top, width, height, (size - w) / 2, (size - h) / 2, w, h)
      return { size, base64: output.toDataURL('image/png').split(',')[1] }
    })
  }, source.toString('base64'))
  await mkdir(docs, { recursive: true })
  for (const { size, base64 } of images) {
    const path =
      size === 512
        ? join(docs, 'logo.png')
        : join(folder, size === 256 ? 'logo.png' : `icon${size}.png`)
    await writeFile(path, Buffer.from(base64, 'base64'))
  }
} finally {
  await browser.close()
}
console.log('已从根目录 logo.png 生成扩展图标、界面 Logo 和文档 Logo。')
