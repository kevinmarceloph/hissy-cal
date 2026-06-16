import { useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import type { CalendarItem } from '../types'
import { PAST_STRIPES, divisionBg, formatTime, minutesToTime, todayISO, logicalNowMinutes, readDayStartHour } from '../utils'
import { useItemCallbacks } from '../context/ItemCallbacks'

interface Props {
  item: CalendarItem
  onClose: () => void
}

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa']

function toISO(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

// Parse a typed date. Accepts ISO `YYYY-M-D` (parsed in local time to avoid UTC day-shift)
// and anything the Date constructor understands ("Jun 15 2026", "6/15/2026"). Returns ISO or null.
function parseDateInput(s: string): string | null {
  const t = s.trim()
  if (!t) return null
  const iso = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/)
  if (iso) {
    const [, y, m, d] = iso.map(Number)
    const date = new Date(y, m - 1, d)
    if (date.getMonth() !== m - 1) return null // reject e.g. Feb 30
    return toISO(date)
  }
  const date = new Date(t)
  return isNaN(date.getTime()) ? null : toISO(date)
}

// Calendar cells for one month, padded to whole weeks (Sunday-first); nulls are blanks.
function monthGrid(year: number, month: number): (Date | null)[] {
  const startDay = new Date(year, month, 1).getDay()
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const cells: (Date | null)[] = Array(startDay).fill(null)
  for (let d = 1; d <= daysInMonth; d++) cells.push(new Date(year, month, d))
  while (cells.length % 7 !== 0) cells.push(null)
  return cells
}

export default function RescheduleModal({ item, onClose }: Props) {
  const { onReschedule, divisionsForDate } = useItemCallbacks()

  // Captured once on open: the logical today + current logical-day minutes (for past-band
  // striping) — past midnight before the day-start hour, "today" is yesterday's page and
  // the minutes are in the extended 1440–1800 range.
  const { today, nowMinutes } = useMemo(() => {
    const dayStartHour = readDayStartHour()
    return { today: todayISO(dayStartHour), nowMinutes: logicalNowMinutes(dayStartHour) }
  }, [])

  const [date, setDate] = useState(today)
  const [dateText, setDateText] = useState(today)
  const [division, setDivision] = useState('')
  const [view, setView] = useState(() => {
    const [y, m] = today.split('-').map(Number)
    return { year: y, month: m - 1 }
  })

  function commit(targetDate: string, targetDivision?: string) {
    onReschedule(item.id, targetDate, targetDivision || undefined)
    onClose()
  }

  function pickDate(d: Date) {
    const iso = toISO(d)
    setDate(iso)
    setDateText(iso)
  }

  function changeDateText(value: string) {
    setDateText(value)
    const parsed = parseDateInput(value)
    if (parsed) {
      setDate(parsed)
      const [y, m] = parsed.split('-').map(Number)
      setView({ year: y, month: m - 1 })
    }
  }

  function stepMonth(dir: -1 | 1) {
    setView(v => {
      const m = v.month + dir
      if (m < 0) return { year: v.year - 1, month: 11 }
      if (m > 11) return { year: v.year + 1, month: 0 }
      return { year: v.year, month: m }
    })
  }

  const cells = monthGrid(view.year, view.month)
  const monthLabel = new Date(view.year, view.month, 1)
    .toLocaleDateString('en-US', { month: 'long', year: 'numeric' })

  // Portaled to <body> so the fixed overlay escapes the dragged item's CSS transform
  // (a transformed ancestor would otherwise become the containing block for `fixed`).
  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40" onClick={onClose}>
      <div
        className="bg-white rounded-xl shadow-2xl border border-slate-200 w-[360px] max-h-[85vh] overflow-y-auto"
        onClick={e => e.stopPropagation()}
        onPointerDown={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-3 border-b border-slate-200 sticky top-0 bg-white">
          <h2 className="text-sm font-semibold text-slate-800">Re-schedule</h2>
          <button onClick={onClose} className="w-6 h-6 flex items-center justify-center rounded hover:bg-slate-100 text-slate-400 text-lg leading-none">×</button>
        </div>

        {/* Today's divisions — quick re-schedule into a band on today */}
        <div className="px-5 pt-4 pb-3">
          <div className="text-[11px] font-semibold tracking-widest uppercase text-slate-400 mb-2">Today</div>
          <div className="space-y-1">
            <button
              onClick={() => commit(today)}
              className="w-full flex items-center gap-2 px-3 py-1.5 rounded-md border border-slate-200 hover:border-slate-400 text-left transition-colors"
            >
              <span className="text-xs font-bold tracking-wider uppercase text-slate-400">Anytime</span>
            </button>
            {divisionsForDate(today).map(d => {
              const isPast = d.endMinutes <= nowMinutes
              const isCurrent = nowMinutes >= d.startMinutes && nowMinutes < d.endMinutes
              return (
                <button
                  key={d.id}
                  onClick={() => commit(today, d.id)}
                  className={`relative overflow-hidden w-full flex items-center gap-2 px-3 py-1.5 rounded-md border text-left transition-colors
                    ${isCurrent ? 'border-red-300' : 'border-slate-200'} hover:border-slate-400`}
                  style={{ backgroundColor: divisionBg(d.color) }}
                >
                  {isPast && <span className="absolute inset-0 pointer-events-none" style={PAST_STRIPES} />}
                  <span className="text-xs font-bold tracking-wider uppercase" style={{ color: d.color }}>{d.name}</span>
                  <span className="flex-1 text-right text-[11px] tabular-nums text-slate-400">
                    {formatTime(minutesToTime(d.startMinutes % 1440))}
                  </span>
                </button>
              )
            })}
          </div>
        </div>

        {/* Pick a date (calendar + text entry) + optional division */}
        <div className="px-5 py-3 border-t border-slate-200">
          <div className="flex items-center justify-between mb-2">
            <button onClick={() => stepMonth(-1)} aria-label="Previous month" className="w-6 h-6 flex items-center justify-center rounded hover:bg-slate-100 text-slate-400 text-lg leading-none">‹</button>
            <span className="text-sm font-medium text-slate-700">{monthLabel}</span>
            <button onClick={() => stepMonth(1)} aria-label="Next month" className="w-6 h-6 flex items-center justify-center rounded hover:bg-slate-100 text-slate-400 text-lg leading-none">›</button>
          </div>

          <div className="grid grid-cols-7 gap-0.5 text-center">
            {WEEKDAYS.map(w => (
              <div key={w} className="text-[10px] font-semibold uppercase text-slate-400 py-1">{w}</div>
            ))}
            {cells.map((cell, i) => {
              if (!cell) return <div key={i} />
              const iso = toISO(cell)
              const isSelected = iso === date
              const isToday = iso === today
              return (
                <button
                  key={i}
                  onClick={() => pickDate(cell)}
                  className={`h-8 rounded text-sm tabular-nums transition-colors
                    ${isSelected
                      ? 'bg-indigo-500 text-white font-medium'
                      : `text-slate-600 hover:bg-slate-100 ${isToday ? 'font-bold text-indigo-600' : ''}`}`}
                >
                  {cell.getDate()}
                </button>
              )
            })}
          </div>

          <input
            type="text"
            value={dateText}
            onChange={e => changeDateText(e.target.value)}
            aria-label="Date"
            placeholder="YYYY-MM-DD"
            className="mt-3 w-full text-sm px-2 py-1.5 rounded border border-slate-200 text-slate-700 tabular-nums"
          />

          <select
            value={division}
            onChange={e => setDivision(e.target.value)}
            aria-label="Division"
            className="mt-2 w-full text-sm px-2 py-1.5 rounded border border-slate-200 text-slate-700"
          >
            <option value="">Anytime</option>
            {divisionsForDate(date).map(d => (
              <option key={d.id} value={d.id}>{d.name}</option>
            ))}
          </select>

          <button
            onClick={() => commit(date, division)}
            className="mt-3 w-full text-sm font-medium px-3 py-2 rounded-md bg-indigo-500 text-white hover:bg-indigo-600 transition-colors"
          >
            Re-schedule
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
