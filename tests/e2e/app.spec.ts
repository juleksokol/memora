import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import { AI_ANSWER, importText } from './helpers'

test('odpowiedź AI: wklejenie, import i nauka bez poprawek', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('main').getByRole('link', { name: 'Szybki import' }).click()
  await page.evaluate((s) => navigator.clipboard.writeText(s), AI_ANSWER)
  await page.getByRole('button', { name: 'Wklej ze schowka' }).click()
  await expect(page.getByText('Poprawne: 6')).toBeVisible()
  await expect(page.getByText('Błędne: 0')).toBeVisible()
  await expect(page.getByRole('textbox', { name: 'Tytuł' })).toHaveValue('Zwierzęta')
  await page.getByRole('button', { name: 'Importuj (6 kart)' }).click()
  await page.getByRole('link', { name: 'Ucz się teraz' }).click()
  await expect(page.getByTestId('card')).toContainText('cat')
  await page.keyboard.press('Space')
  await page.keyboard.press('ArrowRight')
  await expect(page.getByText('1 z 6')).toBeVisible()
  await expect(page.getByTestId('card')).toContainText('dog')
  await page.keyboard.press('z')
  await expect(page.getByText('0 z 6')).toBeVisible()
  await expect(page.getByTestId('card')).toContainText('cat')
})

test('lista z numeracją i e-mail', async ({ page }) => {
  await page.goto('/import')
  await page.getByRole('textbox', { name: 'Wklej odpowiedź' }).fill('1. e-mail - poczta elektroniczna\nbez separatora')
  await expect(page.getByRole('textbox', { name: 'Termin, 1' })).toHaveValue('e-mail')
  await expect(page.getByText('brak separatora')).toBeVisible()
  await page.getByRole('textbox', { name: 'Definicja, 2' }).fill('poprawione')
  await expect(page.getByText('Poprawne: 2')).toBeVisible()
})

test('Turbo nie ma przejść ani animacji i pilnuje kolejności klawiszy', async ({ page }) => {
  const id = await importText(page, AI_ANSWER)
  await page.goto(`/ucz/turbo?zestaw=${id}&start=1`)
  const stage = page.getByTestId('stage')
  await expect(stage).toContainText('cat')
  const animated = await page.evaluate(() =>
    [document.querySelector('.turbo')!, ...document.querySelectorAll('.turbo *')].filter((el) =>
      [null, '::before', '::after'].some((pseudo) => {
        const s = getComputedStyle(el, pseudo)
        return s.transitionDuration.split(',').some((d) => parseFloat(d) > 0) || s.animationName !== 'none'
      }),
    ).length,
  )
  expect(animated).toBe(0)

  const again = page.getByRole('button', { name: /Nie umiem/ })
  await expect(again).toBeDisabled()
  const before = [await stage.boundingBox(), await again.boundingBox()]
  await page.keyboard.press('ArrowRight')
  await expect(page.getByText('0 z 6')).toBeVisible()

  // Po odsłonięciu treść jest podmieniona już w następnej klatce.
  const nextFrame = await page.evaluate(
    () =>
      new Promise<string>((resolve) => {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' }))
        requestAnimationFrame(() => requestAnimationFrame(() => resolve(document.querySelector('[data-testid=stage]')!.textContent)))
      }),
  )
  expect(nextFrame).toContain('kot')
  expect([await stage.boundingBox(), await again.boundingBox()]).toEqual(before)

  await page.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', repeat: true })))
  await expect(page.getByText('0 z 6')).toBeVisible()
  await page.keyboard.press('ArrowLeft')
  await expect(stage).toContainText('dog')
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('Enter')
    await page.keyboard.press('ArrowUp')
  }
  await expect(page.getByRole('heading', { name: 'Koniec sesji' })).toBeVisible()
  await expect(page.getByRole('listitem').filter({ hasText: 'kot' })).toBeVisible()
})

test('autopilot nie ocenia kart', async ({ page }) => {
  const id = await importText(page, 'a | b\nc | d')
  await page.goto(`/ucz/turbo?zestaw=${id}`)
  await page.getByLabel('Autopilot').check()
  await page.getByLabel('Sekundy na termin').fill('1')
  await page.getByLabel('Sekundy na definicję').fill('1')
  await page.keyboard.press('Tab')
  await page.getByRole('button', { name: /^Zacznij/ }).click()
  await expect(page.getByText('Przegląd bierny')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Koniec sesji' })).toBeVisible({ timeout: 10_000 })
  await page.goto('/')
  await expect(page.getByText('Nowych na dziś: 2')).toBeVisible()
})

test('wzory, ceny i wklejony HTML', async ({ page }) => {
  page.on('dialog', () => expect.soft(false, 'skrypt się wykonał').toBe(true))
  const id = await importText(page, 'cena | $5 i $10\npole | $x^2$\nxss | <img src=x onerror=alert(1)><script>alert(2)</script>')
  await page.goto(`/ucz/turbo?zestaw=${id}&start=1`)
  const stage = page.getByTestId('stage')
  await expect(stage).toContainText('cena')
  await page.keyboard.press('Space')
  await expect(stage).toContainText('$5 i $10')
  await expect(stage.locator('.katex')).toHaveCount(0)
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Space')
  await expect(stage.locator('.katex')).toHaveCount(1)
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Space')
  await expect(stage).toContainText('<script>alert(2)</script>')
  await expect(stage.locator('img, script')).toHaveCount(0)
})

test('bez internetu działają dane i wszystkie tryby', async ({ page, context }) => {
  const id = await importText(page, AI_ANSWER)
  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.reload()
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null)
  await context.setOffline(true)
  await page.goto(`/zestawy/${id}`)
  await expect(page.getByRole('heading', { name: 'Zwierzęta' })).toBeVisible()
  for (const [mode, text] of [['cards', 'Odwróć kartę'], ['turbo', 'Nie umiem'], ['learn', 'Prawda czy fałsz?'], ['test', 'Sprawdź test'], ['match', 'Każda pomyłka']] as const) {
    await page.goto(`/ucz/${mode}?zestaw=${id}&start=1`)
    await expect(page.getByText(text).first()).toBeVisible()
  }
  const font = await page.evaluate(async () => (await document.fonts.load('16px KaTeX_Main')).length)
  expect(font).toBeGreaterThan(0)
})

test('przerwana sesja wraca po odświeżeniu', async ({ page }) => {
  const id = await importText(page, AI_ANSWER)
  await page.goto(`/ucz/cards?zestaw=${id}&start=1`)
  await expect(page.getByTestId('card')).toContainText('cat')
  await page.keyboard.press('Space')
  await page.keyboard.press('3')
  await expect(page.getByText('1 z 6')).toBeVisible()
  await page.goto('/')
  await page.getByRole('link', { name: 'Kontynuuj naukę' }).click()
  await expect(page.getByText('1 z 6')).toBeVisible()
  await page.keyboard.press('z')
  await expect(page.getByText('0 z 6')).toBeVisible()
})

test('Nauka: błąd, „Mimo to poprawne” i utrwalenie', async ({ page }) => {
  const id = await importText(page, 'kot | cat\npies | dog')
  await page.goto(`/ucz/learn?zestaw=${id}&start=1`)
  const input = page.getByRole('textbox', { name: 'Twoja odpowiedź' })
  await input.fill('zzz')
  await page.keyboard.press('Enter')
  await expect(page.getByText('Źle')).toBeVisible()
  await page.getByRole('button', { name: 'Mimo to poprawne' }).click()
  await expect(page.getByText('Dobrych z rzędu: 1 z 2')).toBeVisible()
  await page.getByRole('button', { name: 'Dalej' }).click()
  for (let i = 0; i < 3; i++) {
    const q = await page.locator('main .rich').first().textContent()
    await input.fill(q!.includes('kot') ? 'CAT!' : 'dog')
    await page.keyboard.press('Enter')
    await expect(page.getByText('Dobrze', { exact: true })).toBeVisible()
    await page.keyboard.press('Enter')
  }
  await expect(page.getByRole('heading', { name: 'Koniec sesji' })).toBeVisible()
  await expect(page.getByText('Bez ani jednej pomyłki.')).toBeVisible()
})

test('Test: wynik i powtórka błędnych', async ({ page }) => {
  const id = await importText(page, 'kot | cat\npies | dog')
  await page.goto(`/ucz/test?zestaw=${id}`)
  for (const kind of ['Wielokrotny wybór', 'Prawda/fałsz', 'Dopasowanie']) await page.getByLabel(kind).uncheck()
  await page.getByRole('button', { name: 'Zacznij' }).click()
  const inputs = page.getByRole('textbox', { name: 'Twoja odpowiedź' })
  await expect(inputs).toHaveCount(2)
  const first = page.getByRole('group').filter({ hasText: 'kot' })
  await first.getByRole('textbox').fill('cat')
  await page.getByRole('button', { name: 'Sprawdź test' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Sprawdź test' }).click()
  await expect(page.getByRole('heading', { name: 'Wynik: 50%' })).toBeVisible()
  await page.getByRole('button', { name: 'Powtórz tylko błędne' }).click()
  await expect(inputs).toHaveCount(1)
  await expect(page.getByRole('group')).toContainText('pies')
})

test('Dopasowanie: para, kara i rekord', async ({ page }) => {
  const id = await importText(page, 'a1 | b1\na2 | b2\na3 | b3\na4 | b4')
  await page.goto(`/ucz/match?zestaw=${id}&start=1`)
  const tile = (name: string) => page.getByRole('button', { name, exact: true })
  await tile('a1').click()
  await tile('b2').click()
  for (const n of [1, 2, 3, 4]) {
    await tile(`a${n}`).click()
    await tile(`b${n}`).click()
  }
  await expect(page.getByText('Nowy rekord!')).toBeVisible()
  await expect(page.getByText('kara za pomyłki: 2 s')).toBeVisible()
})

test('edytor: autozapis, Ctrl+Enter, kolejność, usuwanie z cofnięciem', async ({ page }) => {
  const id = await importText(page, 'pierwszy | 1\ndrugi | 2')
  await page.goto(`/zestawy/${id}`)
  const terms = page.getByRole('textbox', { name: 'Termin' })
  await terms.first().fill('zmieniony')
  await expect(page.getByText('Zapisano')).toBeVisible()
  await terms.first().press('Control+Enter')
  await expect(terms).toHaveCount(3)
  await expect(terms.last()).toBeFocused()
  await page.keyboard.type('trzeci')
  // Zamknięcie bez czekania na autozapis nie gubi tekstu.
  await page.reload()
  await expect(terms.last()).toHaveValue('trzeci')
  await page.getByRole('button', { name: 'Przenieś wyżej' }).last().click()
  await expect(terms.last()).toHaveValue('drugi')

  const handles = page.getByRole('button', { name: 'Przeciągnij, żeby zmienić kolejność' })
  const [from, to] = [(await handles.last().boundingBox())!, (await handles.first().boundingBox())!]
  await page.mouse.move(from.x + 20, from.y + 20)
  await page.mouse.down()
  await page.mouse.move(to.x + 20, to.y, { steps: 12 })
  await page.mouse.up()
  await expect(terms.first()).toHaveValue('drugi')
  await page.reload()
  await expect(terms.first()).toHaveValue('drugi')

  await page.getByRole('button', { name: 'Usuń kartę' }).first().click()
  await page.getByRole('dialog').getByRole('button', { name: 'Usuń' }).click()
  await expect(terms).toHaveCount(2)
  await page.getByRole('button', { name: 'Cofnij' }).click()
  await expect(terms).toHaveCount(3)
})

test('obrazek jest zmniejszany, a eksport JSON go odtwarza', async ({ page }) => {
  const id = await importText(page, 'kot | cat')
  await page.goto(`/zestawy/${id}`)
  const png = await page.evaluate(async () => {
    const c = document.createElement('canvas')
    c.width = 1600
    c.height = 800
    c.getContext('2d')!.fillRect(0, 0, 900, 800)
    return c.toDataURL('image/png').split(',')[1]!
  })
  await page.getByText('Przykład, notatka, obrazek, audio').click()
  await page.getByLabel('Wybierz obrazek').setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })
  const image = page.getByRole('img', { name: 'Obrazek do karty' })
  await expect(image).toBeVisible()
  expect(await image.evaluate((i: HTMLImageElement) => [i.naturalWidth, i.naturalHeight])).toEqual([640, 320])

  await page.getByRole('main').getByRole('button', { name: 'Więcej' }).click()
  await page.getByRole('menuitem', { name: 'Eksportuj' }).click()
  const wait = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Pobierz' }).click()
  const json = await readFile(await (await wait).path(), 'utf8')
  expect(JSON.parse(json).cards[0].image.mime).toBe('image/webp')
  await page.getByRole('button', { name: 'Zamknij' }).click()
  await page.getByRole('main').getByRole('button', { name: 'Więcej' }).click()
  await page.getByRole('menuitem', { name: 'Usuń' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Usuń' }).click()
  await expect(page.getByText('Nie masz jeszcze zestawów.')).toBeVisible()

  await page.goto('/import')
  await page.getByLabel('Wgraj plik').setInputFiles({ name: 'z.json', mimeType: 'application/json', buffer: Buffer.from(json) })
  await page.getByRole('button', { name: 'Importuj (1 karta)' }).click()
  await page.getByRole('link', { name: 'Otwórz zestaw' }).click()
  await page.getByText('Uzupełnione: obrazek').click()
  await expect(image).toBeVisible()
})

test('kopia: pobranie, usunięcie wszystkiego i wczytanie', async ({ page }) => {
  await importText(page, AI_ANSWER)
  await page.goto('/ustawienia')
  await expect(page.getByText('Chmura nie jest skonfigurowana')).toBeVisible()
  const wait = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Pobierz kopię' }).click()
  const path = await (await wait).path()
  await page.getByRole('button', { name: 'Usuń wszystkie dane' }).click()
  const confirm = page.getByRole('dialog').getByRole('button', { name: 'Usuń wszystkie dane' })
  await expect(confirm).toBeDisabled()
  await page.getByRole('textbox', { name: /Wpisz USUŃ/ }).fill('usuń')
  await confirm.click()
  await expect(page.getByText('Usunięto wszystkie dane')).toBeVisible()
  await page.getByLabel('Wczytaj kopię').setInputFiles(path)
  await expect(page.getByRole('dialog')).toContainText('Karty 6')
  await page.getByRole('button', { name: 'Scal' }).click()
  await expect(page.getByText('Wczytano kopię')).toBeVisible()
  await page.goto('/zestawy')
  await expect(page.getByRole('heading', { name: 'Zwierzęta' })).toBeVisible()
})

test('import 2000 kart nie zawiesza strony', async ({ page }) => {
  await page.goto('/import')
  const text = Array.from({ length: 2000 }, (_, i) => `termin ${i} | definicja numer ${i}`).join('\n')
  await page.evaluate(() => {
    const w = window as unknown as { longest: number }
    w.longest = 0
    new PerformanceObserver((l) => l.getEntries().forEach((e) => (w.longest = Math.max(w.longest, e.duration)))).observe({ entryTypes: ['longtask'] })
  })
  // Prawdziwe wklejenie; `fill` wpisuje linie po kolei i sam trwa kilka sekund nawet na pustej stronie.
  await page.evaluate((s) => navigator.clipboard.writeText(s), text)
  await page.getByRole('textbox', { name: 'Wklej odpowiedź' }).press('Control+v')
  await page.getByRole('button', { name: 'Importuj (2000 kart)' }).click()
  await expect(page.getByRole('link', { name: 'Ucz się teraz' })).toBeVisible()
  const longest = await page.evaluate(() => (window as unknown as { longest: number }).longest)
  console.log(`najdłuższe zablokowanie strony: ${Math.round(longest)} ms`)
  expect(longest).toBeLessThan(1000)
})

test('pytania i odpowiedzi wklejone prosto z dokumentu', async ({ page }) => {
  await page.goto('/import')
  await page.evaluate(async () => {
    const html = `<h1>Ogród</h1><h2>Dział 1</h2>
      <p><strong>1. What is a spade? What is it for?</strong></p><p>A tool for digging, see <code>spade | sand</code>.</p>
      <p><strong>2. Which tool is used for:</strong></p><ul><li><p>grass: <code>mower</code></p></li><li><p>soil: <code>barrow</code></p></li></ul>
      <h2>Dział 2</h2><p><strong>1. How to plant a tree?</strong></p><p>Dig a hole first.</p>`
    const plain = 'Ogród\n\nDział 1\n\n1. What is a spade? What is it for?'
    await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([plain], { type: 'text/plain' }) })])
  })
  const box = page.getByRole('textbox', { name: 'Wklej odpowiedź' })
  await box.click()
  await page.keyboard.press('Control+V')
  await expect(page.getByRole('button', { name: 'Importuj (3 karty)' })).toBeEnabled()
  await expect(page.getByRole('textbox', { name: 'Tytuł' })).toHaveValue('Ogród')
  await page.getByRole('button', { name: 'Wyczyść' }).click()
  await page.getByRole('button', { name: 'Wklej ze schowka' }).click()
  await page.getByRole('button', { name: 'Importuj (3 karty)' }).click()
  await page.getByRole('link', { name: 'Ucz się teraz' }).click()
  await expect(page.getByRole('button', { name: 'Odwróć kartę' })).toBeVisible()
  await page.keyboard.press('Space')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Space')
  await expect(page.getByRole('listitem').filter({ hasText: 'barrow' }).first()).toBeVisible()
  await expect(page.locator('li code').first()).toHaveText('mower')
})
