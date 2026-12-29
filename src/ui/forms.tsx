import { useState, type FormEvent } from 'react'
import { createDeck, createSubject, updateDeck, updateSubject } from '../db/repo'
import type { Deck, Subject } from '../db/types'
import { LANGS } from '../lib/langs'
import { ttsSupported, useVoices, voicesFor } from '../lib/tts'
import { t } from '../strings'
import { Button, cx, Field, Modal } from './base'
import { useMissingVoice } from './media'

/** Wszystkie kolory dają czytelny biały napis na zakładce. */
export const SUBJECT_COLORS = ['#7b2d5e', '#a3352b', '#8a4b08', '#5a6410', '#1c6a42', '#0f6674', '#1d5ba3', '#5146a8', '#4d5563']

export function LangSelect({ value, onChange, optional }: { value: string; onChange: (v: string) => void; optional?: boolean }) {
  return (
    <select className="field" value={value} onChange={(e) => onChange(e.target.value)}>
      {(optional || !value) && <option value="">{t.common.none}</option>}
      {value && !LANGS.some(([c]) => c === value) && <option value={value}>{value}</option>}
      {LANGS.map(([code, name]) => (
        <option key={code} value={code}>
          {name}
        </option>
      ))}
    </select>
  )
}

export function SubjectForm({ subject, onClose }: { subject?: Subject; onClose: () => void }) {
  const [name, setName] = useState(subject?.name ?? '')
  const [color, setColor] = useState(subject?.color ?? SUBJECT_COLORS[0]!)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const value = { name: name.trim(), color }
    if (subject) await updateSubject(subject.id, value)
    else await createSubject(value.name, value.color)
    onClose()
  }
  return (
    <Modal title={subject ? t.subjects.editTitle : t.subjects.add} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <Field label={t.common.name}>
          <input className="field" value={name} onChange={(e) => setName(e.target.value)} required pattern=".*\S.*" maxLength={80} autoFocus />
        </Field>
        <fieldset>
          <legend className="mb-1 text-sm font-semibold">{t.common.color}</legend>
          <div className="flex flex-wrap gap-1">
            {SUBJECT_COLORS.map((c, i) => (
              <label key={c} className="grid size-11 cursor-pointer place-items-center rounded-lg has-focus-visible:outline-3 has-focus-visible:outline-accent">
                <input type="radio" name="color" className="sr-only" aria-label={t.subjects.colorNames[i]} checked={color.toLowerCase() === c} onChange={() => setColor(c)} />
                <span className={cx('size-8 rounded-full', color.toLowerCase() === c && 'ring-3 ring-ink ring-offset-2 ring-offset-surface')} style={{ background: c }} />
              </label>
            ))}
            <input type="color" className="h-11 w-14 cursor-pointer rounded-lg bg-transparent" aria-label={t.subjects.customColor} value={/^#[0-9a-f]{6}$/i.test(color) ? color : '#7b2d5e'} onChange={(e) => setColor(e.target.value)} />
          </div>
        </fieldset>
        <FormButtons onClose={onClose} />
      </form>
    </Modal>
  )
}

function FormButtons({ onClose }: { onClose: () => void }) {
  return (
    <div className="flex justify-end gap-2 pt-2">
      <Button onClick={onClose}>{t.common.cancel}</Button>
      <Button type="submit" variant="primary">
        {t.common.save}
      </Button>
    </div>
  )
}

function VoiceSelect({ label, lang, value, onChange }: { label: string; lang: string; value: string; onChange: (v: string) => void }) {
  const voices = voicesFor(useVoices(), lang)
  const problem = useMissingVoice(lang)
  return (
    <Field label={label} hint={problem}>
      <select className="field" value={value} disabled={!ttsSupported || voices.length === 0} onChange={(e) => onChange(e.target.value)}>
        <option value="">{t.decks.autoVoice}</option>
        {voices.map((v) => (
          <option key={v.voiceURI} value={v.voiceURI}>
            {v.name}
          </option>
        ))}
      </select>
    </Field>
  )
}

export function DeckForm({ deck, subjects, subjectId = null, onClose, onCreated }: { deck?: Deck; subjects: Subject[]; subjectId?: string | null; onClose: () => void; onCreated?: (d: Deck) => void }) {
  const [f, setF] = useState({
    title: deck?.title ?? '',
    description: deck?.description ?? '',
    subjectId: deck ? deck.subjectId : subjectId,
    termLang: deck?.termLang ?? '',
    defLang: deck?.defLang ?? '',
    termVoice: deck?.termVoice ?? '',
    defVoice: deck?.defVoice ?? '',
  })
  const set = (p: Partial<typeof f>) => setF((old) => ({ ...old, ...p }))
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const value = { ...f, title: f.title.trim() }
    if (deck) await updateDeck(deck.id, value)
    else onCreated?.(await createDeck(value))
    onClose()
  }
  return (
    <Modal title={deck ? t.decks.editTitle : t.decks.add} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <Field label={t.common.title}>
          <input className="field" value={f.title} onChange={(e) => set({ title: e.target.value })} required pattern=".*\S.*" maxLength={200} autoFocus />
        </Field>
        <Field label={t.common.description}>
          <textarea className="field" rows={2} value={f.description} onChange={(e) => set({ description: e.target.value })} />
        </Field>
        <Field label={t.common.subject}>
          <select className="field" value={f.subjectId ?? ''} onChange={(e) => set({ subjectId: e.target.value || null })}>
            <option value="">{t.common.noSubject}</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t.decks.termLang}>
            <LangSelect optional value={f.termLang} onChange={(termLang) => set({ termLang, termVoice: '' })} />
          </Field>
          <VoiceSelect label={t.decks.termVoice} lang={f.termLang} value={f.termVoice} onChange={(termVoice) => set({ termVoice })} />
          <Field label={t.decks.defLang}>
            <LangSelect optional value={f.defLang} onChange={(defLang) => set({ defLang, defVoice: '' })} />
          </Field>
          <VoiceSelect label={t.decks.defVoice} lang={f.defLang} value={f.defVoice} onChange={(defVoice) => set({ defVoice })} />
        </div>
        <FormButtons onClose={onClose} />
      </form>
    </Modal>
  )
}
