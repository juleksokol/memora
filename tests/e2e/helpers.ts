import { expect, type Page } from '@playwright/test'

export const AI_ANSWER = `Oto Twoje fiszki:

\`\`\`json
{"title":"Zwierzęta","termLang":"en-US","defLang":"pl-PL","cards":[
{"term":"cat","definition":"kot","example":"The cat sleeps.","note":""},
{"term":"dog","definition":"pies"},
{"term":"mouse","definition":"mysz"},
{"term":"horse","definition":"koń"},
{"term":"cow","definition":"krowa"},
{"term":"formula","definition":"Wzór $x^2$ kosztuje $5 i $10"}
]}
\`\`\`
Powodzenia!`

/** Importuje tekst i zwraca id nowego zestawu. */
export async function importText(page: Page, text: string): Promise<string> {
  await page.goto('/import')
  await page.getByRole('textbox', { name: 'Wklej odpowiedź' }).fill(text)
  await page.getByRole('button', { name: /^Importuj \(/ }).click()
  const open = page.getByRole('link', { name: 'Otwórz zestaw' })
  await expect(open).toBeVisible()
  return (await open.getAttribute('href'))!.split('/').pop()!
}
