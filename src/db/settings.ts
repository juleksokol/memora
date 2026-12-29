import type { ModeOptions, Settings, StudyMode } from './types'
import { db } from './db'

export const SETTINGS_ID = 'settings'

const mode = (p: Partial<ModeOptions> = {}): ModeOptions => ({ scope: 'due', shuffle: false, direction: 'term', tts: false, ...p })

export const defaultSettings: Settings = {
  id: SETTINGS_ID,
  createdAt: 0,
  updatedAt: 0,
  deletedAt: null,
  dirty: 0,
  theme: 'system',
  newPerDay: 20,
  modes: {
    cards: mode(),
    turbo: mode(),
    learn: mode(),
    test: mode({ scope: 'all', shuffle: true }),
    match: mode({ scope: 'all', shuffle: true }),
  },
  turbo: { showTerm: false, autopilot: false, termSeconds: 3, defSeconds: 4 },
  test: { count: 10, open: true, choice: true, boolean: true, matching: true },
  matchPairs: 6,
}

export function withDefaults(s: Partial<Settings> | undefined): Settings {
  if (!s) return defaultSettings
  const modes = { ...defaultSettings.modes }
  for (const m of Object.keys(modes) as StudyMode[]) modes[m] = { ...modes[m], ...s.modes?.[m] }
  return {
    ...defaultSettings,
    ...s,
    modes,
    turbo: { ...defaultSettings.turbo, ...s.turbo },
    test: { ...defaultSettings.test, ...s.test },
  }
}

export const readSettings = async () => withDefaults(await db.settings.get(SETTINGS_ID))

export async function updateSettings(patch: Partial<Settings>) {
  await db.transaction('rw', db.settings, async () => {
    const s = await readSettings()
    const now = Date.now()
    await db.settings.put({ ...s, ...patch, createdAt: s.createdAt || now, updatedAt: Math.max(now, s.updatedAt + 1), dirty: 1 })
  })
}
