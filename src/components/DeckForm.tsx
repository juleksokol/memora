import { useState } from 'react'
import type { Deck, Subject } from '../lib/types'
import { LANGS } from '../lib/types'
import { useVoices } from '../lib/tts'
import { btnGhost, btnPrimary, field, Label, Modal } from './ui'

export interface DeckValues {
  title: string
  description: string
  subjectId: string | null
  termLang: string
  defLang: string
  termVoice: string
  defVoice: string
}

interface Props {
  deck?: Deck
  subjects: Subject[]
  initialSubjectId?: string | null
  onClose: () => void
  onSave: (v: DeckValues) => Promise<void> | void
}

export default function DeckForm({ deck, subjects, initialSubjectId, onClose, onSave }: Props) {
  const [v, setV] = useState<DeckValues>({
    title: deck?.title ?? '',
    description: deck?.description ?? '',
    subjectId: deck ? deck.subjectId : initialSubjectId ?? null,
    termLang: deck?.termLang ?? '',
    defLang: deck?.defLang ?? '',
    termVoice: deck?.termVoice ?? '',
    defVoice: deck?.defVoice ?? '',
  })
  const voices = useVoices()
  const forLang = (lang: string) => (lang ? voices.filter((x) => x.lang.toLowerCase().startsWith(lang.slice(0, 2).toLowerCase())) : voices)
  const set = <K extends keyof DeckValues>(k: K, val: DeckValues[K]) => setV((p) => ({ ...p, [k]: val }))

  return (
    <Modal title={deck ? 'Ustawienia zestawu' : 'Nowy zestaw'} onClose={onClose}>
      <form
        className="space-y-3"
        onSubmit={async (e) => {
          e.preventDefault()
          await onSave({ ...v, title: v.title.trim() || 'Nowy zestaw' })
        }}
      >
        <Label text="Tytuł">
          <input className={field} autoFocus value={v.title} onChange={(e) => set('title', e.target.value)} />
        </Label>
        <Label text="Opis (opcjonalnie)">
          <textarea className={field} rows={2} value={v.description} onChange={(e) => set('description', e.target.value)} />
        </Label>
        <Label text="Przedmiot / dziedzina">
          <select className={field} value={v.subjectId ?? ''} onChange={(e) => set('subjectId', e.target.value || null)}>
            <option value="">Bez przedmiotu</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </Label>
        <div className="grid gap-3 sm:grid-cols-2">
          <Label text="Język terminu">
            <select className={field} value={v.termLang} onChange={(e) => set('termLang', e.target.value)}>
              {LANGS.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.label}
                </option>
              ))}
            </select>
          </Label>
          <Label text="Język definicji">
            <select className={field} value={v.defLang} onChange={(e) => set('defLang', e.target.value)}>
              {LANGS.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.label}
                </option>
              ))}
            </select>
          </Label>
          <Label text="Głos czytający termin">
            <select className={field} value={v.termVoice} onChange={(e) => set('termVoice', e.target.value)}>
              <option value="">Automatyczny</option>
              {forLang(v.termLang).map((x) => (
                <option key={x.voiceURI} value={x.voiceURI}>
                  {x.name} ({x.lang})
                </option>
              ))}
            </select>
          </Label>
          <Label text="Głos czytający definicję">
            <select className={field} value={v.defVoice} onChange={(e) => set('defVoice', e.target.value)}>
              <option value="">Automatyczny</option>
              {forLang(v.defLang).map((x) => (
                <option key={x.voiceURI} value={x.voiceURI}>
                  {x.name} ({x.lang})
                </option>
              ))}
            </select>
          </Label>
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" className={btnGhost} onClick={onClose}>
            Anuluj
          </button>
          <button type="submit" className={btnPrimary}>
            Zapisz zestaw
          </button>
        </div>
      </form>
    </Modal>
  )
}
