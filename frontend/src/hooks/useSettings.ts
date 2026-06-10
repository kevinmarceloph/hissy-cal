import { useState } from 'react'
import { DEFAULT_DIVISIONS, DEFAULT_CATEGORIES, type DivisionConfig, type CategoryConfig } from '../utils'

// Shared with useTheme — both read/modify/write the same prefs blob, each touching
// only its own field, so they never clobber one another.
const PREFS_KEY = 'hissycal-prefs-v1'

const DEFAULT_DAY_START_HOUR = 6

function readPrefs(): Record<string, unknown> {
  try { return JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}') }
  catch { return {} }
}

function isDivisionConfig(d: unknown): d is DivisionConfig {
  return !!d && typeof d === 'object'
    && typeof (d as DivisionConfig).id === 'string'
    && typeof (d as DivisionConfig).name === 'string'
    && typeof (d as DivisionConfig).color === 'string'
    && typeof (d as DivisionConfig).startMinutes === 'number'
    && typeof (d as DivisionConfig).endMinutes === 'number'
}

function readDivisions(): DivisionConfig[] {
  const raw = readPrefs().divisions
  if (Array.isArray(raw) && raw.length > 0 && raw.every(isDivisionConfig)) return raw
  return DEFAULT_DIVISIONS
}

function isCategoryConfig(c: unknown): c is CategoryConfig {
  return !!c && typeof c === 'object'
    && typeof (c as CategoryConfig).id === 'string'
    && typeof (c as CategoryConfig).shortcode === 'string'
    && typeof (c as CategoryConfig).name === 'string'
    && typeof (c as CategoryConfig).color === 'string'
}

// Empty array is allowed (and persists) — deleting all categories should stick. Only an
// absent/malformed value falls back to DEFAULT_CATEGORIES (which is empty: categories are opt-in).
function readCategories(): CategoryConfig[] {
  const raw = readPrefs().categories
  if (Array.isArray(raw) && raw.every(isCategoryConfig)) return raw
  return DEFAULT_CATEGORIES
}

function readDayStartHour(): number {
  const raw = readPrefs().dayStartHour
  return typeof raw === 'number' && raw >= 0 && raw <= 23 ? raw : DEFAULT_DAY_START_HOUR
}

function writePref(key: string, value: unknown) {
  localStorage.setItem(PREFS_KEY, JSON.stringify({ ...readPrefs(), [key]: value }))
}

export function useSettings() {
  const [divisions, setDivisionsState] = useState<DivisionConfig[]>(readDivisions)
  const [categories, setCategoriesState] = useState<CategoryConfig[]>(readCategories)
  const [dayStartHour, setDayStartHourState] = useState<number>(readDayStartHour)

  function setDivisions(next: DivisionConfig[]) {
    writePref('divisions', next)
    setDivisionsState(next)
  }

  function setCategories(next: CategoryConfig[]) {
    writePref('categories', next)
    setCategoriesState(next)
  }

  function setDayStartHour(h: number) {
    writePref('dayStartHour', h)
    setDayStartHourState(h)
  }

  return { divisions, categories, dayStartHour, setDivisions, setCategories, setDayStartHour }
}
