import type { Theme } from '../hooks/useTheme'

const THEMES: { id: Theme; label: string }[] = [
  { id: 'default', label: 'Default' },
  { id: 'dark',    label: 'Dark'    },
  { id: 'soft',    label: 'Soft'    },
]

interface Props {
  theme: Theme
  onChange: (t: Theme) => void
}

export default function ThemePicker({ theme, onChange }: Props) {
  return (
    <div className="flex items-center gap-0.5 rounded-full border border-slate-200 px-1 py-0.5">
      {THEMES.map(t => (
        <button
          key={t.id}
          onClick={() => onChange(t.id)}
          className={`text-xs px-2 py-0.5 rounded-full transition-colors leading-none ${
            theme === t.id
              ? 'bg-indigo-500 text-white'
              : 'text-slate-400 hover:text-slate-600 hover:bg-slate-100'
          }`}
        >
          {t.label}
        </button>
      ))}
    </div>
  )
}
