import { Play, Volume2 } from 'lucide-react'
import type { Card, Deck } from '../lib/types'
import { speak } from '../lib/tts'
import { playAudio } from '../lib/media'
import Rich from './Rich'
import { btnIcon } from './ui'

export function SpeakButton({ text, lang, voice }: { text: string; lang?: string; voice?: string }) {
  return (
    <button
      type="button"
      className={btnIcon}
      aria-label="Odczytaj na głos"
      onClick={(e) => {
        e.stopPropagation()
        speak(text, lang, voice)
      }}
    >
      <Volume2 size={18} />
    </button>
  )
}

export function CardFace({ card, deck, show, back }: { card: Card; deck?: Deck; show: 'term' | 'def'; back: boolean }) {
  const text = show === 'term' ? card.term : card.definition
  const lang = show === 'term' ? deck?.termLang : deck?.defLang
  const voice = show === 'term' ? deck?.termVoice : deck?.defVoice
  return (
    <div className="index-card flex h-full w-full flex-col overflow-auto rounded-2xl border border-line bg-surface p-6 text-center shadow-sm">
      <div className="my-auto">
        {show === 'term' && card.image && (
          <img src={card.image} alt="" className="mx-auto mb-4 max-h-40 rounded-lg object-contain" />
        )}
        <Rich text={text} className="font-serif text-2xl leading-snug sm:text-3xl" />
        {back && card.example && <Rich text={card.example} className="mt-4 font-serif text-base italic text-muted" />}
        {back && card.note && <Rich text={card.note} className="mt-2 text-sm text-muted" />}
      </div>
      <div className="mt-3 flex justify-center gap-1">
        <SpeakButton text={text} lang={lang} voice={voice} />
        {show === 'term' && card.audio && (
          <button
            type="button"
            className={btnIcon}
            aria-label="Odtwórz nagranie"
            onClick={(e) => {
              e.stopPropagation()
              playAudio(card.audio)
            }}
          >
            <Play size={18} />
          </button>
        )}
      </div>
    </div>
  )
}
