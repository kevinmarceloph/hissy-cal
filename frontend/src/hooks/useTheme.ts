import { useState, useEffect } from 'react'

export type Theme = 'default' | 'dark' | 'soft'

const PREFS_KEY = 'hissycal-prefs-v1'

function readPersistedTheme(): Theme {
  try {
    const prefs = JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}')
    if (prefs.theme === 'dark' || prefs.theme === 'soft') return prefs.theme
    return 'default'
  } catch { return 'default' }
}

function applyTheme(theme: Theme) {
  if (theme === 'default') document.documentElement.removeAttribute('data-theme')
  else document.documentElement.setAttribute('data-theme', theme)
}

// Apply immediately on module load to avoid flash
applyTheme(readPersistedTheme())

export function useTheme() {
  const [theme, setThemeState] = useState<Theme>(readPersistedTheme)

  useEffect(() => { applyTheme(theme) }, [theme])

  function setTheme(t: Theme) {
    try {
      const prefs = JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}')
      localStorage.setItem(PREFS_KEY, JSON.stringify({ ...prefs, theme: t }))
    } catch { /* ignore */ }
    setThemeState(t)
  }

  return { theme, setTheme }
}
