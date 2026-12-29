import { t } from '../strings'
import { createDeck, createSubject, importCards } from './repo'
import { planImport } from '../lib/importParser'
import { SUBJECT_COLORS } from '../ui/forms'

export async function addSampleDeck() {
  const subject = await createSubject(t.sample.subject, SUBJECT_COLORS[0]!)
  const deck = await createDeck({ title: t.sample.title, description: t.sample.description, subjectId: subject.id, defLang: 'pl-PL' })
  const rows = t.sample.cards.map(([term, definition, example, note]) => ({ term, definition, example, note }))
  await importCards(deck.id, planImport([], rows, 'add'))
  return deck
}
