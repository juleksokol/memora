import { useSyncExternalStore } from 'react'
import { plainText } from './markdown'

export const ttsSupported = 'speechSynthesis' in globalThis

let voices: SpeechSynthesisVoice[] = ttsSupported ? speechSynthesis.getVoices() : []

function subscribe(fn: () => void) {
  if (!ttsSupported) return () => {}
  const update = () => {
    voices = speechSynthesis.getVoices()
    fn()
  }
  speechSynthesis.addEventListener('voiceschanged', update)
  update()
  return () => speechSynthesis.removeEventListener('voiceschanged', update)
}

export const useVoices = () => useSyncExternalStore(subscribe, () => voices)

const base = (lang: string) => lang.toLowerCase().split(/[-_]/)[0]!

export const voicesFor = (all: readonly SpeechSynthesisVoice[], lang: string) => (lang ? all.filter((v) => base(v.lang) === base(lang)) : [...all])

export const stopSpeaking = () => {
  if (ttsSupported) speechSynthesis.cancel()
}

/** Kończy się po przeczytaniu, przerwaniu albo błędzie; nigdy nie wisi. */
export function speak(source: string, lang: string, voiceUri: string): Promise<void> {
  const text = plainText(source)
  if (!ttsSupported || !text) return Promise.resolve()
  speechSynthesis.cancel()
  return new Promise((resolve) => {
    const u = new SpeechSynthesisUtterance(text)
    const available = speechSynthesis.getVoices()
    const voice = available.find((v) => v.voiceURI === voiceUri) ?? voicesFor(available, lang || 'pl').find((v) => !lang || v.lang === lang) ?? voicesFor(available, lang || 'pl')[0]
    if (lang) u.lang = lang
    if (voice) {
      u.voice = voice
      u.lang = voice.lang
    }
    // Część przeglądarek gubi zdarzenie „end”.
    const guard = setTimeout(resolve, 4000 + text.length * 150)
    u.onend = u.onerror = () => {
      clearTimeout(guard)
      resolve()
    }
    speechSynthesis.speak(u)
  })
}
