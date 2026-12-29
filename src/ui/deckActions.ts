import { deleteDeck, duplicateDeck, resetProgress } from '../db/repo'
import type { Deck } from '../db/types'
import { t } from '../strings'
import { confirmDelete, toast, toastUndo } from './feedback'

export async function askDeleteDeck(deck: Deck): Promise<boolean> {
  if (!(await confirmDelete(t.decks.deleteTitle(deck.title), t.decks.deleteBody))) return false
  toastUndo(t.decks.deleted, await deleteDeck(deck.id))
  return true
}

export async function askResetDeck(deck: Deck) {
  if (!(await confirmDelete(t.decks.resetTitle, t.decks.resetBody, t.decks.reset))) return
  toastUndo(t.decks.resetDone, await resetProgress(deck.id))
}

export async function copyDeck(deck: Deck) {
  await duplicateDeck(deck.id)
  toast(t.decks.duplicated)
}
