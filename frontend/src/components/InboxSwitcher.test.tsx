import { describe, it, expect, vi } from 'vitest'
import { useRef } from 'react'
import { render, screen, fireEvent } from '@testing-library/react'
import InboxSwitcher from './InboxSwitcher'
import type { InboxData } from '../types'

const inboxes: InboxData[] = [
  { id: 'a', name: 'Inbox', items: [] },
  { id: 'b', name: 'Later', items: [{ id: 'h', type: 'task', text: 'x', children: [], state: 'todo', priority: 0, expanded: false }] },
]

type SwitcherProps = Omit<React.ComponentProps<typeof InboxSwitcher>, 'anchorRef'>

function Wrapper(props: SwitcherProps) {
  const anchorRef = useRef<HTMLButtonElement>(null)
  return (
    <>
      <button ref={anchorRef}>anchor</button>
      <InboxSwitcher {...props} anchorRef={anchorRef} />
    </>
  )
}

function setup(over: Partial<SwitcherProps> = {}) {
  const props: SwitcherProps = {
    inboxes,
    activeInboxId: 'a',
    onSelect: vi.fn(),
    onRename: vi.fn(),
    onAdd: vi.fn(),
    onDelete: vi.fn(),
    onClose: vi.fn(),
    ...over,
  }
  render(<Wrapper {...props} />)
  return props
}

describe('InboxSwitcher', () => {
  it('renders every inbox by name with its item count', () => {
    setup()
    const names = screen.getAllByLabelText('Inbox name') as HTMLInputElement[]
    expect(names.map(n => n.value)).toEqual(['Inbox', 'Later'])
    expect(screen.getByText('0')).toBeInTheDocument()
    expect(screen.getByText('1')).toBeInTheDocument()
  })

  it('clicking a row (outside the name input) fires onSelect with that inbox id and closes', () => {
    const { onSelect, onClose } = setup()
    // The item-count badge is part of the row but not the name input, which stops
    // propagation so edits don't also switch the active inbox.
    fireEvent.click(screen.getByText('1'))
    expect(onSelect).toHaveBeenCalledWith('b')
    expect(onClose).toHaveBeenCalled()
  })

  it('editing the name input fires onRename without switching', () => {
    const { onRename, onSelect } = setup()
    fireEvent.change(screen.getByDisplayValue('Inbox'), { target: { value: 'Renamed' } })
    expect(onRename).toHaveBeenCalledWith('a', 'Renamed')
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('delete is disabled for a non-empty inbox', () => {
    setup()
    expect(screen.getByLabelText('Delete Later')).toBeDisabled()
  })

  it('delete is disabled for the last remaining inbox', () => {
    setup({ inboxes: [inboxes[0]], activeInboxId: 'a' })
    expect(screen.getByLabelText('Delete Inbox')).toBeDisabled()
  })

  it('delete fires onDelete for an empty, non-last inbox', () => {
    const { onDelete } = setup()
    fireEvent.click(screen.getByLabelText('Delete Inbox'))
    expect(onDelete).toHaveBeenCalledWith('a')
  })

  it('"+ New inbox" fires onAdd and closes', () => {
    const { onAdd, onClose } = setup()
    fireEvent.click(screen.getByText('+ New inbox'))
    expect(onAdd).toHaveBeenCalled()
    expect(onClose).toHaveBeenCalled()
  })
})
