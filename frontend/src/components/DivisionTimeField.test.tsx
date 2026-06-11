import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import DivisionTimeField from './DivisionTimeField'

function setup(startMinutes = 360, endMinutes = 720) {
  const onCommit = vi.fn()
  render(<DivisionTimeField startMinutes={startMinutes} endMinutes={endMinutes} onCommit={onCommit} />)
  return { onCommit }
}

describe('DivisionTimeField', () => {
  it('displays the window compactly, with extended hours in 25:00 notation', () => {
    setup(1500, 1800)
    expect(screen.getByText('25:00–30:00')).toBeTruthy()
  })

  it('click swaps to an input pre-filled with the raw HH:MM-HH:MM window', () => {
    setup()
    fireEvent.click(screen.getByText('6am–12pm'))
    const input = screen.getByRole('textbox') as HTMLInputElement
    expect(input.value).toBe('06:00-12:00')
  })

  it('Enter commits the parsed window', () => {
    const { onCommit } = setup()
    fireEvent.click(screen.getByText('6am–12pm'))
    const input = screen.getByRole('textbox') as HTMLInputElement
    fireEvent.change(input, { target: { value: '7:30-13:00' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onCommit).toHaveBeenCalledWith(450, 780)
    expect(screen.queryByRole('textbox')).toBeNull()
  })

  it('blur commits too', () => {
    const { onCommit } = setup()
    fireEvent.click(screen.getByText('6am–12pm'))
    const input = screen.getByRole('textbox') as HTMLInputElement
    fireEvent.change(input, { target: { value: '24:00-25:00' } })
    fireEvent.blur(input)
    expect(onCommit).toHaveBeenCalledWith(1440, 1500)
  })

  it('invalid input reverts without committing', () => {
    const { onCommit } = setup()
    fireEvent.click(screen.getByText('6am–12pm'))
    const input = screen.getByRole('textbox') as HTMLInputElement
    fireEvent.change(input, { target: { value: '9pm-10pm' } })  // am/pm not accepted here
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onCommit).not.toHaveBeenCalled()
    expect(screen.getByText('6am–12pm')).toBeTruthy()
  })

  it('a single time (no end) reverts without committing', () => {
    const { onCommit } = setup()
    fireEvent.click(screen.getByText('6am–12pm'))
    const input = screen.getByRole('textbox') as HTMLInputElement
    fireEvent.change(input, { target: { value: '07:00' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onCommit).not.toHaveBeenCalled()
  })

  it('Escape cancels without committing', () => {
    const { onCommit } = setup()
    fireEvent.click(screen.getByText('6am–12pm'))
    const input = screen.getByRole('textbox') as HTMLInputElement
    fireEvent.change(input, { target: { value: '07:00-13:00' } })
    fireEvent.keyDown(input, { key: 'Escape' })
    expect(onCommit).not.toHaveBeenCalled()
    expect(screen.getByText('6am–12pm')).toBeTruthy()
  })
})
