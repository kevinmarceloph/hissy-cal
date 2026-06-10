import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import SettingsPanel from './SettingsPanel'
import type { DivisionConfig, CategoryConfig } from '../utils'

const divisions: DivisionConfig[] = [
  { id: 'a', name: 'Alpha', color: '#ff0000', startMinutes: 360, endMinutes: 720 },
  { id: 'b', name: 'Beta', color: '#00ff00', startMinutes: 720, endMinutes: 1080 },
]

const categories: CategoryConfig[] = [
  { id: 'c1', shortcode: 'HC', name: 'HissyCal', color: '#eab308' },
  { id: 'c2', shortcode: 'WK', name: 'Work', color: '#2563eb' },
]

function setup(over: Partial<React.ComponentProps<typeof SettingsPanel>> = {}) {
  const props = {
    divisions,
    categories,
    dayStartHour: 6,
    onChangeDivisions: vi.fn(),
    onChangeCategories: vi.fn(),
    onChangeDayStartHour: vi.fn(),
    onDeleteDivision: vi.fn(),
    onClose: vi.fn(),
    ...over,
  }
  render(<SettingsPanel {...props} />)
  return props
}

describe('SettingsPanel', () => {
  it('renders divisions in order', () => {
    setup()
    const names = screen.getAllByLabelText('Division name') as HTMLInputElement[]
    expect(names.map(n => n.value)).toEqual(['Alpha', 'Beta'])
  })

  it('moving a division down fires onChangeDivisions with swapped order', () => {
    const { onChangeDivisions } = setup()
    fireEvent.click(screen.getAllByLabelText('Move down')[0])
    expect(onChangeDivisions).toHaveBeenCalledWith([divisions[1], divisions[0]])
  })

  it('disables Move up on the first row and Move down on the last', () => {
    setup()
    expect(screen.getAllByLabelText('Move up')[0]).toBeDisabled()
    expect(screen.getAllByLabelText('Move down')[1]).toBeDisabled()
  })

  it('renaming fires onChangeDivisions with the new name', () => {
    const { onChangeDivisions } = setup()
    fireEvent.change(screen.getAllByLabelText('Division name')[0], { target: { value: 'Renamed' } })
    expect(onChangeDivisions).toHaveBeenCalledWith([{ ...divisions[0], name: 'Renamed' }, divisions[1]])
  })

  it('recoloring fires onChangeDivisions with the new color', () => {
    const { onChangeDivisions } = setup()
    fireEvent.change(screen.getByLabelText('Alpha color'), { target: { value: '#123456' } })
    expect(onChangeDivisions).toHaveBeenCalledWith([{ ...divisions[0], color: '#123456' }, divisions[1]])
  })

  it('committing a valid time fires onChangeDivisions with parsed minutes', () => {
    const { onChangeDivisions } = setup()
    const startInputs = screen.getAllByDisplayValue('06:00')
    fireEvent.change(startInputs[0], { target: { value: '30:00' } })
    fireEvent.blur(startInputs[0])
    expect(onChangeDivisions).toHaveBeenCalledWith([{ ...divisions[0], startMinutes: 1800 }, divisions[1]])
  })

  it('reverts an invalid time and does not fire onChangeDivisions', () => {
    const { onChangeDivisions } = setup()
    const input = screen.getAllByDisplayValue('06:00')[0] as HTMLInputElement
    fireEvent.change(input, { target: { value: 'nonsense' } })
    fireEvent.blur(input)
    expect(input.value).toBe('06:00')
    expect(onChangeDivisions).not.toHaveBeenCalled()
  })

  it('adding a division appends a new one', () => {
    const { onChangeDivisions } = setup()
    fireEvent.click(screen.getByText('+ Add division'))
    const arg = vi.mocked(onChangeDivisions).mock.calls[0][0] as DivisionConfig[]
    expect(arg).toHaveLength(3)
    expect(arg[2].startMinutes).toBe(1080) // last division's endMinutes
  })

  it('deleting fires onDeleteDivision with the id', () => {
    const { onDeleteDivision } = setup()
    fireEvent.click(screen.getByLabelText('Delete Alpha'))
    expect(onDeleteDivision).toHaveBeenCalledWith('a')
  })

  it('renders categories in order', () => {
    setup()
    const names = screen.getAllByLabelText('Category name') as HTMLInputElement[]
    expect(names.map(n => n.value)).toEqual(['HissyCal', 'Work'])
  })

  it('editing a shortcode fires onChangeCategories', () => {
    const { onChangeCategories } = setup()
    fireEvent.change(screen.getAllByLabelText('Category shortcode')[0], { target: { value: 'HQ' } })
    expect(onChangeCategories).toHaveBeenCalledWith([{ ...categories[0], shortcode: 'HQ' }, categories[1]])
  })

  it('moving a category down fires onChangeCategories with swapped order', () => {
    const { onChangeCategories } = setup()
    fireEvent.click(screen.getAllByLabelText('Move category down')[0])
    expect(onChangeCategories).toHaveBeenCalledWith([categories[1], categories[0]])
  })

  it('adding a category appends an empty-shortcode row', () => {
    const { onChangeCategories } = setup()
    fireEvent.click(screen.getByText('+ Add category'))
    const arg = vi.mocked(onChangeCategories).mock.calls[0][0] as CategoryConfig[]
    expect(arg).toHaveLength(3)
    expect(arg[2].shortcode).toBe('')
  })

  it('deleting a category fires onChangeCategories without it', () => {
    const { onChangeCategories } = setup()
    fireEvent.click(screen.getByLabelText('Delete HissyCal'))
    expect(onChangeCategories).toHaveBeenCalledWith([categories[1]])
  })

  it('changing day-start hour fires onChangeDayStartHour', () => {
    const { onChangeDayStartHour } = setup()
    fireEvent.change(screen.getByRole('combobox'), { target: { value: '14' } })
    expect(onChangeDayStartHour).toHaveBeenCalledWith(14)
  })

  it('clicking the backdrop closes', () => {
    const { onClose } = setup()
    fireEvent.click(screen.getByText('Day Divisions').closest('div')!.parentElement!.parentElement!)
    expect(onClose).toHaveBeenCalled()
  })
})
