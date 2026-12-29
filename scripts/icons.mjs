// Generuje ikony PNG z public/favicon.svg: node scripts/icons.mjs
import { readFileSync } from 'node:fs'
import { chromium } from '@playwright/test'

const svg = readFileSync('public/favicon.svg', 'utf8')
const square = svg.replace('rx="14"', '')
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {})
const page = await browser.newPage()
async function render(file, size, source, scale = 1) {
  const pad = (size * (1 - scale)) / 2
  await page.setViewportSize({ width: size, height: size })
  await page.setContent(`<style>body{margin:0;background:${scale < 1 ? '#7b2d5e' : 'transparent'}}svg{display:block;margin:${pad}px;width:${size * scale}px;height:${size * scale}px}</style>${source}`)
  await page.screenshot({ path: `public/${file}`, omitBackground: true })
}
await render('icon-192.png', 192, svg)
await render('icon-512.png', 512, svg)
await render('icon-maskable-512.png', 512, square, 0.8)
await render('apple-touch-icon.png', 180, square)
await browser.close()
