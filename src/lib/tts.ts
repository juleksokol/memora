import { useEffect, useState } from 'react'

const supported = () => typeof window !== 'undefined' && 'speechSynthesis' in window

export function speak(text: string, lang?: string, voiceURI?: string) {
  if (!supported()) return
  const plain = text.replace(/\$[^$]*\$/g, ' ').replace(/[*_`#]/g, '')
  window.speechSynthesis.cancel()
  const u = new SpeechSynthesisUtterance(plain)
  if (lang) u.lang = lang
  const voices = window.speechSynthesis.getVoices()
  const chosen =
    (voiceURI ? voices.find((v) => v.voiceURI === voiceURI) : undefined) ??
    (lang ? voices.find((v) => v.lang.toLowerCase().startsWith(lang.slice(0, 2).toLowerCase())) : undefined)
  if (chosen) {
    u.voice = chosen
    u.lang = chosen.lang
  }
  window.speechSynthesis.speak(u)
}

export function useVoices(): SpeechSynthesisVoice[] {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>(() => (supported() ? window.speechSynthesis.getVoices() : []))
  useEffect(() => {
    if (!supported()) return
    const h = () => setVoices(window.speechSynthesis.getVoices())
    h()
    window.speechSynthesis.addEventListener('voiceschanged', h)
    return () => window.speechSynthesis.removeEventListener('voiceschanged', h)
  }, [])
  return voices
}
