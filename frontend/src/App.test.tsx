import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react'
import App from './App'

afterEach(cleanup)

// The header collapses its secondary controls (theme, settings, day actions) into a
// single overflow menu below the xl breakpoint so they stay reachable on mobile/tablet.
describe('App header overflow menu', () => {
  it('is collapsed by default', () => {
    render(<App />)
    const menuBtn = screen.getByRole('button', { name: 'Menu' })
    expect(menuBtn).toHaveAttribute('aria-expanded', 'false')
    // "Settings" as text only exists inside the overflow menu (desktop uses a ⚙ icon).
    expect(screen.queryByText('Settings')).toBeNull()
  })

  it('opens to reveal every secondary control, then closes when re-clicked', () => {
    render(<App />)
    const menuBtn = screen.getByRole('button', { name: 'Menu' })

    fireEvent.click(menuBtn)
    expect(menuBtn).toHaveAttribute('aria-expanded', 'true')
    const popover = screen.getByText('Settings').parentElement as HTMLElement
    for (const label of ['Settings', 'Export day', 'Import day', 'Save', 'Reset']) {
      expect(within(popover).getByText(label)).toBeInTheDocument()
    }

    fireEvent.click(menuBtn)
    expect(menuBtn).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText('Settings')).toBeNull()
  })

  it('closes when the backdrop is tapped', () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }))
    expect(screen.getByText('Settings')).toBeInTheDocument()

    const backdrop = document.querySelector('.fixed.inset-0') as HTMLElement
    fireEvent.click(backdrop)
    expect(screen.queryByText('Settings')).toBeNull()
  })
})
