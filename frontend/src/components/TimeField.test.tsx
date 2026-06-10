import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import TimeField from './TimeField'

// The time label sits to the RIGHT of the text, so ArrowLeft (at the caret's
// start) is what walks focus back to the text. A full select-all (which the
// field does on entry) must NOT count as "at the start".
describe('TimeField navigate-back (ArrowLeft at start)', () => {
  function setup() {
    const onNavigateBack = vi.fn()
    const onCommit = vi.fn()
    render(
      <TimeField
        startTime="09:00"
        showEndTime={false}
        initiallyEditing
        onCommit={onCommit}
        onNavigateBack={onNavigateBack}
      />,
    )
    return { input: screen.getByRole('textbox') as HTMLInputElement, onNavigateBack, onCommit }
  }

  it('navigates back when the caret is collapsed at the start', () => {
    const { input, onNavigateBack, onCommit } = setup()
    input.setSelectionRange(0, 0)
    fireEvent.keyDown(input, { key: 'ArrowLeft' })
    expect(onNavigateBack).toHaveBeenCalledTimes(1)
    expect(onCommit).toHaveBeenCalled()
  })

  it('does NOT navigate back while the value is fully selected (entry state)', () => {
    const { input, onNavigateBack } = setup()
    input.setSelectionRange(0, input.value.length)
    fireEvent.keyDown(input, { key: 'ArrowLeft' })
    expect(onNavigateBack).not.toHaveBeenCalled()
  })
})
