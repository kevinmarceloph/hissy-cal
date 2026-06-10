import { minutesToTime, parseDivisionTime, formatTime, categoryPillStyle, type DivisionConfig, type CategoryConfig } from '../utils'

interface Props {
  divisions: DivisionConfig[]
  categories: CategoryConfig[]
  dayStartHour: number
  onChangeDivisions: (divisions: DivisionConfig[]) => void
  onChangeCategories: (categories: CategoryConfig[]) => void
  onChangeDayStartHour: (hour: number) => void
  onDeleteDivision: (id: string) => void
  onClose: () => void
  // Backend sync (Phase 9) — only shown when a backend is configured.
  backendEnabled?: boolean
  apiToken?: string
  onSaveApiToken?: (token: string) => void
}

// Uncontrolled time field: commits on blur/Enter via parseDivisionTime; reverts to the
// last good value on invalid input. Keyed by division id so reorders keep the right field.
function TimeInput({ minutes, onCommit }: { minutes: number; onCommit: (m: number) => void }) {
  function commit(e: React.FocusEvent<HTMLInputElement> | React.KeyboardEvent<HTMLInputElement>) {
    const el = e.currentTarget
    const parsed = parseDivisionTime(el.value)
    if (parsed === null) el.value = minutesToTime(minutes)
    else onCommit(parsed)
  }
  return (
    <input
      type="text"
      defaultValue={minutesToTime(minutes)}
      onBlur={commit}
      onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }}
      className="w-16 text-xs tabular-nums px-1.5 py-1 rounded border border-slate-200 text-slate-600"
    />
  )
}

export default function SettingsPanel({
  divisions, categories, dayStartHour, onChangeDivisions, onChangeCategories, onChangeDayStartHour, onDeleteDivision, onClose,
  backendEnabled, apiToken, onSaveApiToken,
}: Props) {
  function update(index: number, patch: Partial<DivisionConfig>) {
    onChangeDivisions(divisions.map((d, i) => (i === index ? { ...d, ...patch } : d)))
  }

  function move(index: number, dir: -1 | 1) {
    const target = index + dir
    if (target < 0 || target >= divisions.length) return
    const next = [...divisions]
    ;[next[index], next[target]] = [next[target], next[index]]
    onChangeDivisions(next)
  }

  function add() {
    const last = divisions[divisions.length - 1]
    const start = last ? last.endMinutes : 0
    onChangeDivisions([
      ...divisions,
      { id: `div-${Date.now()}`, name: 'New', color: '#64748b', startMinutes: start, endMinutes: Math.min(start + 60, 1800) },
    ])
  }

  function updateCat(index: number, patch: Partial<CategoryConfig>) {
    onChangeCategories(categories.map((c, i) => (i === index ? { ...c, ...patch } : c)))
  }

  function moveCat(index: number, dir: -1 | 1) {
    const target = index + dir
    if (target < 0 || target >= categories.length) return
    const next = [...categories]
    ;[next[index], next[target]] = [next[target], next[index]]
    onChangeCategories(next)
  }

  function addCat() {
    onChangeCategories([
      ...categories,
      { id: `cat-${Date.now()}`, shortcode: '', name: '', color: '#64748b' },
    ])
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40" onClick={onClose}>
      <div
        className="bg-white rounded-xl shadow-2xl border border-slate-200 w-[560px] max-h-[80vh] overflow-y-auto"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-3 border-b border-slate-200 sticky top-0 bg-white">
          <h2 className="text-sm font-semibold text-slate-800">Day Divisions</h2>
          <button onClick={onClose} className="w-6 h-6 flex items-center justify-center rounded hover:bg-slate-100 text-slate-400 text-lg leading-none">×</button>
        </div>

        <div className="px-5 py-4 space-y-2">
          {divisions.map((d, i) => (
            <div key={d.id} className="flex items-center gap-1.5" data-divrow={d.id}>
              <div className="flex flex-col">
                <button
                  onClick={() => move(i, -1)}
                  disabled={i === 0}
                  aria-label="Move up"
                  className="text-slate-400 hover:text-slate-700 disabled:opacity-20 text-xs leading-none h-3"
                >▲</button>
                <button
                  onClick={() => move(i, 1)}
                  disabled={i === divisions.length - 1}
                  aria-label="Move down"
                  className="text-slate-400 hover:text-slate-700 disabled:opacity-20 text-xs leading-none h-3"
                >▼</button>
              </div>
              <input
                type="color"
                value={d.color}
                onChange={e => update(i, { color: e.target.value })}
                aria-label={`${d.name} color`}
                className="w-7 h-7 rounded border border-slate-200 cursor-pointer bg-transparent p-0.5"
              />
              <input
                type="text"
                value={d.name}
                onChange={e => update(i, { name: e.target.value })}
                aria-label="Division name"
                className="flex-1 text-sm px-2 py-1 rounded border border-slate-200 text-slate-700"
              />
              <TimeInput minutes={d.startMinutes} onCommit={m => update(i, { startMinutes: m })} />
              <span className="text-slate-300 text-xs">–</span>
              <TimeInput minutes={d.endMinutes} onCommit={m => update(i, { endMinutes: m })} />
              <button
                onClick={() => onDeleteDivision(d.id)}
                aria-label={`Delete ${d.name}`}
                className="w-6 h-6 flex items-center justify-center rounded hover:bg-red-50 text-slate-300 hover:text-red-500 text-sm"
              >×</button>
            </div>
          ))}

          <button
            onClick={add}
            className="text-xs px-3 py-1.5 rounded border border-dashed border-slate-300 text-slate-500 hover:bg-slate-50 hover:border-slate-400"
          >
            + Add division
          </button>
        </div>

        <div className="px-5 py-4 border-t border-slate-200 space-y-2">
          <h3 className="text-sm font-semibold text-slate-800 mb-1">Categories</h3>
          <p className="text-xs text-slate-400 -mt-1">Type a shortcode + space at the start of an item to tag it (e.g. <span className="font-mono">HW </span>).</p>
          {categories.map((c, i) => (
            <div key={c.id} className="flex items-center gap-1.5" data-catrow={c.id}>
              <div className="flex flex-col">
                <button
                  onClick={() => moveCat(i, -1)}
                  disabled={i === 0}
                  aria-label="Move category up"
                  className="text-slate-400 hover:text-slate-700 disabled:opacity-20 text-xs leading-none h-3"
                >▲</button>
                <button
                  onClick={() => moveCat(i, 1)}
                  disabled={i === categories.length - 1}
                  aria-label="Move category down"
                  className="text-slate-400 hover:text-slate-700 disabled:opacity-20 text-xs leading-none h-3"
                >▼</button>
              </div>
              {/* Live preview pill — looks exactly like the item pill; clicking it opens the picker. */}
              <div className="relative w-14 h-7 flex-shrink-0">
                <span
                  className="absolute inset-0 flex items-center justify-center rounded text-xs font-semibold overflow-hidden pointer-events-none"
                  style={categoryPillStyle(c.color)}
                >
                  {c.shortcode}
                </span>
                <input
                  type="color"
                  value={c.color}
                  onChange={e => updateCat(i, { color: e.target.value })}
                  aria-label={`${c.name} color`}
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                />
              </div>
              <input
                type="text"
                value={c.shortcode}
                onChange={e => updateCat(i, { shortcode: e.target.value })}
                aria-label="Category shortcode"
                placeholder="HW"
                className="w-16 text-sm font-mono px-2 py-1 rounded border border-slate-200 text-slate-700"
              />
              <input
                type="text"
                value={c.name}
                onChange={e => updateCat(i, { name: e.target.value })}
                aria-label="Category name"
                placeholder="Housework"
                className="flex-1 text-sm px-2 py-1 rounded border border-slate-200 text-slate-700"
              />
              <button
                onClick={() => onChangeCategories(categories.filter(x => x.id !== c.id))}
                aria-label={`Delete ${c.name}`}
                className="w-6 h-6 flex items-center justify-center rounded hover:bg-red-50 text-slate-300 hover:text-red-500 text-sm"
              >×</button>
            </div>
          ))}

          <button
            onClick={addCat}
            className="text-xs px-3 py-1.5 rounded border border-dashed border-slate-300 text-slate-500 hover:bg-slate-50 hover:border-slate-400"
          >
            + Add category
          </button>
        </div>

        <div className="px-5 py-3 border-t border-slate-200 flex items-center gap-2">
          <label className="text-sm text-slate-600">Day starts at</label>
          <select
            value={dayStartHour}
            onChange={e => onChangeDayStartHour(Number(e.target.value))}
            className="text-sm px-2 py-1 rounded border border-slate-200 text-slate-700"
          >
            {Array.from({ length: 24 }, (_, h) => (
              <option key={h} value={h}>{formatTime(minutesToTime(h * 60))}</option>
            ))}
          </select>
          <span className="text-xs text-slate-400">— where the view opens (display only)</span>
        </div>

        {backendEnabled && (
          <div className="px-5 py-3 border-t border-slate-200">
            <label className="text-sm text-slate-600 block mb-1">Sync token</label>
            <div className="flex items-center gap-2">
              <input
                type="password"
                defaultValue={apiToken}
                aria-label="Sync token"
                placeholder="Paste your API token"
                className="flex-1 text-sm px-2 py-1 rounded border border-slate-200 text-slate-700"
                onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }}
                onBlur={e => onSaveApiToken?.(e.target.value)}
              />
              <button
                onClick={() => onSaveApiToken?.((document.querySelector('input[aria-label="Sync token"]') as HTMLInputElement)?.value ?? '')}
                className="text-xs px-3 py-1.5 rounded border border-slate-200 text-slate-500 hover:bg-slate-50"
              >
                Save &amp; reload
              </button>
            </div>
            <span className="text-xs text-slate-400">Stored on this device only; reloads to sync.</span>
          </div>
        )}
      </div>
    </div>
  )
}
