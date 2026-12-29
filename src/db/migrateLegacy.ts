import Dexie from 'dexie'
import { convertLegacy } from '../lib/legacy'
import { getMeta, restore, setMeta } from './repo'

export const LEGACY_DB = 'memora'

/** Kopiuje dane z bazy pierwszej wersji aplikacji. Starej bazy nie kasuje. */
export async function migrateLegacyDb() {
  if (await getMeta('legacyMigrated')) return
  if (await Dexie.exists(LEGACY_DB)) {
    const old = new Dexie(LEGACY_DB)
    await old.open()
    const read = (name: string) => (old.tables.some((t) => t.name === name) ? old.table(name).toArray() : Promise.resolve([]))
    const [subjects, decks, cards, sessions, tombstones] = await Promise.all(['subjects', 'decks', 'cards', 'sessions', 'tombstones'].map(read))
    old.close()
    await restore(convertLegacy({ subjects, decks, cards, sessions }), 'merge')
    // Chmura mogła jeszcze nie wiedzieć o tych usunięciach; użyje ich pierwsza synchronizacja.
    await setMeta('legacyTombstones', tombstones)
  }
  await setMeta('legacyMigrated', true)
}
