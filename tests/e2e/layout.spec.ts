import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { AI_ANSWER, importText } from './helpers'

test.use({ viewport: { width: 360, height: 740 }, hasTouch: true })

const LONG = `${'bardzodługiesłowobezspacji'.repeat(6)} | ${'x'.repeat(300)}`

for (const theme of ['light', 'dark'] as const) {
  test(`360 px (${theme}): nic nie wychodzi poza szerokość, przyciski mają 44 px, dostępność`, async ({ page }) => {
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
      const study = path.includes('start=1')
      await expect(study ? page.getByRole('progressbar', { name: 'Postęp sesji' }) : page.getByRole('heading', { level: 1 })).toBeVisible()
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
      if (path.includes(long)) continue
      const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
      expect.soft(violations.map((v) => `${v.id}: ${v.nodes.map((n) => `${n.target.join(' ')} ${n.any[0]?.message ?? ''}`).slice(0, 3).join(' | ')}`), `dostępność ${path}`).toEqual([])
    }
  })
}
