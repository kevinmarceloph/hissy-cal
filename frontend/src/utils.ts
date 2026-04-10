import type React from 'react'

export function timeToMinutes(t: string): number {
  const [h, m] = t.split(':').map(Number)
  return h * 60 + m
}

export function formatTime(t: string): string {
  const [h, m] = t.split(':').map(Number)
  const ampm = h < 12 ? 'AM' : 'PM'
  const displayH = h % 12 === 0 ? 12 : h % 12
  return m === 0 ? `${displayH} ${ampm}` : `${displayH}:${String(m).padStart(2, '0')}`
}

export function minutesToTime(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
}

export const PAST_STRIPES: React.CSSProperties = {
  background: 'repeating-linear-gradient(-45deg, transparent, transparent 5px, rgba(100,116,139,0.09) 5px, rgba(100,116,139,0.09) 10px)',
  backgroundAttachment: 'fixed',
}

export function computeEndTime(scheduledTime: string, durationMinutes: number): string {
  const [h, m] = scheduledTime.split(':').map(Number)
  const totalMin = h * 60 + m + durationMinutes
  const endH = Math.floor(totalMin / 60) % 24
  const endM = totalMin % 60
  return `${String(endH).padStart(2, '0')}:${String(endM).padStart(2, '0')}`
}
