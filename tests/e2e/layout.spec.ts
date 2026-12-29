import { expect, test } from '@playwright/test'
import { AI_ANSWER, importText } from './helpers'

test.use({ viewport: { width: 360, height: 740 }, hasTouch: true })

const LONG = `${'bardzodługiesłowobezspacji'.repeat(6)} | ${'x'.repeat(300)}`

for (const theme of ['light', 'dark'] as const) {
  test(`360 px (${theme}): nic nie wychodzi poza szerokość, przyciski mają 44 px`, async ({ page }) => {
    test.setTimeout(90_000)
    await page.emulateMedia({ colorScheme: theme })
    const id = await importText(page, AI_ANSWER)
    const long = await importText(page, `${LONG}\nb | c\nd | $$\\int_0^1 ${'x + '.repeat(40)} 1$$\ne | f`)
    const paths = ['/', '/zestawy', '/przedmioty', '/import', '/szukaj', '/ustawienia', '/nie-ma', `/zestawy/${id}`, `/zestawy/${long}`]
    for (const mode of ['cards', 'turbo', 'learn', 'test', 'match']) {
      paths.push(`/ucz/${mode}?zestaw=${id}`, `/ucz/${mode}?zestaw=${id}&start=1`, `/ucz/${mode}?zestaw=${long}&start=1`)
    }
    for (const path of paths) {
      await page.goto(path)
      await page.waitForFunction(() => !document.body.textContent!.includes('Wczytuję…'))
      await page.waitForTimeout(150)
      await page.screenshot({ path: `test-results/ekrany/${theme}-${path.replace(id, 'ID').replace(long, 'LONG').replace(/\W+/g, '_')}.png` })
      const problems = await page.evaluate(() => {
        const out: string[] = []
        const w = document.documentElement.clientWidth
        if (document.documentElement.scrollWidth > w) out.push(`strona: ${document.documentElement.scrollWidth}`)
        for (const el of document.querySelectorAll<HTMLElement>('a, button, input, select, textarea, h1, h2, p')) {
          const r = el.getBoundingClientRect()
          if (!r.width || el.closest('.sr-only, [inert], [role=table]') || el.classList.contains('sr-only')) continue
          if (r.right > w + 1 || r.left < -1) out.push(`${el.tagName} ${el.textContent?.slice(0, 30)}: ${r.left}–${r.right}`)
          const inText = el.closest('.rich, h2, li') && el.tagName === 'A'
          if (el.matches('a, button') && !inText && r.height < 43.5) out.push(`niski ${el.tagName} ${el.textContent?.slice(0, 30)}: ${r.height}`)
        }
        return out
      })
      expect.soft(problems, path).toEqual([])
    }
  })
}
