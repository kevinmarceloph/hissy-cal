import { useState } from 'react'

type Theme = 'default' | 'dark' | 'soft'

const PREFS_KEY = 'hissycal-prefs-v1'

function getInitialTheme(): Theme {
  try {
    const raw = localStorage.getItem(PREFS_KEY)
    if (raw) {
      const { theme } = JSON.parse(raw)
      if (theme === 'dark' || theme === 'soft' || theme === 'default') return theme
    }
  } catch { /* ignore */ }
  return 'default'
}

export function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify({ theme }))
  } catch { /* ignore */ }
}

const THEMES: { id: Theme; label: string }[] = [
  { id: 'default', label: 'Default' },
  { id: 'dark',    label: 'Dark'    },
  { id: 'soft',    label: 'Soft'    },
]

export default function ThemePicker() {
  const [theme, setTheme] = useState<Theme>(getInitialTheme)

  function handleSelect(t: Theme) {
    setTheme(t)
    applyTheme(t)
  }

  return (
    <div className="flex items-center gap-0.5 px-3 pb-2">
      {THEMES.map(t => (
        <button
          key={t.id}
          onClick={() => handleSelect(t.id)}
          className={`flex items-center gap-1 text-xs rounded px-1.5 py-0.5 transition-colors ${
            theme === t.id
              ? 'text-slate-600 font-medium'
              : 'text-slate-400 hover:text-slate-500'
          }`}
        >
          <span style={{ fontSize: 8, lineHeight: 1 }}>{theme === t.id ? '◉' : '○'}</span>
          {t.label}
        </button>
      ))}
    </div>
  )
}
