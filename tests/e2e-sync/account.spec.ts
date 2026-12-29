import { expect, test, type Page } from '@playwright/test'
import { importText } from '../e2e/helpers'

async function signIn(page: Page, email: string, create: boolean) {
  await page.goto('/ustawienia')
  if (create) await page.getByRole('button', { name: 'Nie mam konta' }).click()
  await page.getByRole('textbox', { name: 'E-mail' }).fill(email)
  await page.getByLabel('Hasło').fill('tajne-haslo')
  await page.getByRole('button', { name: create ? 'Załóż konto' : 'Zaloguj', exact: true }).click()
}
const synced = (page: Page) => expect(page.getByText('Zsynchronizowano')).toBeVisible()

test('dwa urządzenia, a potem inne konto na tym samym urządzeniu', async ({ page, browser }) => {
  test.setTimeout(60_000)
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  const id = Date.now()
  await importText(page, '{"title":"Z telefonu","cards":[{"term":"a","definition":"b"}]}')
  await signIn(page, `ala${id}@example.com`, true)
  await synced(page)

  const other = await (await browser.newContext({ baseURL: 'http://localhost:4174', locale: 'pl-PL' })).newPage()
  await signIn(other, `ala${id}@example.com`, false)
  await synced(other)
  await other.goto('/zestawy')
  await expect(other.getByRole('heading', { name: 'Z telefonu' })).toBeVisible()

  await page.getByRole('button', { name: 'Wyloguj' }).click()
  await signIn(page, `ola${id}@example.com`, true)
  await expect(page.getByText('Na tym urządzeniu są dane z innego konta')).toBeVisible()
  const backup = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Pokaż dane z tego konta' }).click()
  await backup
  await synced(page)
  await page.goto('/zestawy')
  await expect(page.getByText('Nie masz jeszcze zestawów.')).toBeVisible()

  await signOutAndFail(page, `ala${id}@example.com`)
  expect(errors).toEqual([])
})

async function signOutAndFail(page: Page, email: string) {
  await page.goto('/ustawienia')
  await page.getByRole('button', { name: 'Wyloguj' }).click()
  await page.getByRole('textbox', { name: 'E-mail' }).fill(email)
  await page.getByLabel('Hasło').fill('zle-haslo')
  await page.getByRole('button', { name: 'Zaloguj', exact: true }).click()
  await expect(page.getByRole('alert')).toHaveText('Błędny e-mail lub hasło.')
  await page.getByRole('button', { name: 'Nie pamiętam hasła' }).click()
  await expect(page.getByRole('alert')).toContainText('wysłaliśmy')
}
