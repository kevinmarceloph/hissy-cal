import { describe, it, expect, beforeEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useSettings } from './useSettings'
import { DEFAULT_DIVISIONS, type DivisionConfig } from '../utils'

const PREFS_KEY = 'hissycal-prefs-v1'

beforeEach(() => {
  localStorage.clear()
})

const customDivisions: DivisionConfig[] = [
  { id: 'work', name: 'Work', color: '#ff0000', startMinutes: 540, endMinutes: 1020 },
  { id: 'rest', name: 'Rest', color: '#0000ff', startMinutes: 1020, endMinutes: 1440 },
]

describe('useSettings', () => {
  it('defaults to DEFAULT_DIVISIONS and dayStartHour 6 when prefs are empty', () => {
    const { result } = renderHook(() => useSettings())
    expect(result.current.divisions).toEqual(DEFAULT_DIVISIONS)
    expect(result.current.dayStartHour).toBe(6)
  })

  it('reads persisted divisions and dayStartHour', () => {
    localStorage.setItem(PREFS_KEY, JSON.stringify({ divisions: customDivisions, dayStartHour: 14 }))
    const { result } = renderHook(() => useSettings())
    expect(result.current.divisions).toEqual(customDivisions)
    expect(result.current.dayStartHour).toBe(14)
  })

  it('persists divisions via setDivisions and round-trips', () => {
    const { result } = renderHook(() => useSettings())
    act(() => result.current.setDivisions(customDivisions))
    expect(result.current.divisions).toEqual(customDivisions)
    expect(JSON.parse(localStorage.getItem(PREFS_KEY)!).divisions).toEqual(customDivisions)
  })

  it('persists dayStartHour via setDayStartHour', () => {
    const { result } = renderHook(() => useSettings())
    act(() => result.current.setDayStartHour(14))
    expect(result.current.dayStartHour).toBe(14)
    expect(JSON.parse(localStorage.getItem(PREFS_KEY)!).dayStartHour).toBe(14)
  })

  it('coexists with a pre-seeded theme in the same prefs blob', () => {
    localStorage.setItem(PREFS_KEY, JSON.stringify({ theme: 'dark' }))
    const { result } = renderHook(() => useSettings())
    act(() => result.current.setDivisions(customDivisions))
    const prefs = JSON.parse(localStorage.getItem(PREFS_KEY)!)
    expect(prefs.theme).toBe('dark')
    expect(prefs.divisions).toEqual(customDivisions)
  })

  it('falls back to defaults when persisted divisions are malformed', () => {
    localStorage.setItem(PREFS_KEY, JSON.stringify({ divisions: [{ id: 'x' }] }))
    const { result } = renderHook(() => useSettings())
    expect(result.current.divisions).toEqual(DEFAULT_DIVISIONS)
  })
})
