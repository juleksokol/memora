import type { CardFields } from '../lib/importParser'
import { db } from './db'
import { updateCard } from './repo'

/*
 * Zapis do IndexedDB może nie zdążyć przed zamknięciem karty przeglądarki.
 * Do czasu autozapisu tekst leży więc także w localStorage, który zapisuje się od razu.
 */
const PREFIX = 'memora.draft.'

export function saveDraft(cardId: string, fields: CardFields) {
  try {
    localStorage.setItem(PREFIX + cardId, JSON.stringify({ at: Date.now(), fields }))
  } catch {
    // Brak miejsca lub tryb prywatny: zostaje zwykły autozapis.
  }
}

export const clearDraft = (cardId: string) => localStorage.removeItem(PREFIX + cardId)

export async function applyDrafts() {
  for (const key of Object.keys(localStorage).filter((k) => k.startsWith(PREFIX))) {
    const id = key.slice(PREFIX.length)
    try {
      const { at, fields } = JSON.parse(localStorage.getItem(key)!) as { at: number; fields: CardFields }
      const card = await db.cards.get(id)
      if (card && card.deletedAt === null && at >= card.updatedAt) await updateCard(id, fields)
    } catch {
      // Uszkodzony szkic nie może zablokować startu aplikacji.
    }
    localStorage.removeItem(key)
  }
}
