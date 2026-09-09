// The platform-neutral core (time math, parsers, tree/visual-order helpers, ids,
// view-state eviction) moved to packages/shared (M1b) so the mobile app shares it.
// This module re-exports all of it — every existing `from './utils'` import keeps
// working — and keeps only the web-bound helpers below (CSS styles, localStorage).
import type React from 'react'
import { DEFAULT_DAY_START_HOUR, setDayStartHourProvider } from 'hissycal-shared'

export * from 'hissycal-shared'

// Day-start hour read straight from the shared prefs blob (same key useSettings/useTheme
// use), so plain call sites (store init, quick actions) resolve the logical today without
// threading the setting through props. Registered as the shared core's provider so the
// shared `todayISO()` default respects it.
function readDayStartHourFromPrefs(): number {
  try {
    const raw = (JSON.parse(localStorage.getItem('hissycal-prefs-v1') ?? '{}') as { dayStartHour?: unknown }).dayStartHour
    return typeof raw === 'number' && raw >= 0 && raw <= 23 ? raw : DEFAULT_DAY_START_HOUR
  } catch { return DEFAULT_DAY_START_HOUR }
}
setDayStartHourProvider(readDayStartHourFromPrefs)

export const PAST_STRIPES: React.CSSProperties = {
  background: 'var(--past-stripes)',
  backgroundAttachment: 'fixed',
}

// Band background derived from a division's accent color. The per-theme
// --division-bg-alpha var (themes.css) controls tint strength so arbitrary
// user colors work without per-color CSS rules.
export function divisionBg(color: string): string {
  return `color-mix(in srgb, ${color} calc(var(--division-bg-alpha) * 100%), transparent)`
}

// Inline style for a category pill: a soft, theme-aware fill (the color mixed ~30% into the
// surface — pale on light themes, muted-dark on the dark theme) with the theme's ink text, which
// stays legible on the soft fill for any color. The hairline is the color pushed 30% toward the
// ink so even a near-white pill on a light surface (or near-black on dark) keeps a visible edge.
// Shared by the item pill (CategoryText) and the Settings preview swatch.
export function categoryPillStyle(color: string): React.CSSProperties {
  return {
    backgroundColor: `color-mix(in srgb, ${color} 30%, var(--bg-surface))`,
    color: 'var(--text-1)',
    boxShadow: `inset 0 0 0 1px color-mix(in srgb, ${color} 70%, var(--text-1))`,
  }
}
