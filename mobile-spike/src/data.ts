import type { Division } from './logic'

export const SAMPLE: Division[] = [
  {
    id: 'morning', name: 'Morning', color: '#f59e0b',
    items: [
      {
        id: 'b-routine', text: 'Morning routine', type: 'block',
        children: [
          { id: 't-meds', text: 'Meds + water', type: 'task' },
          { id: 't-stretch', text: 'Stretch', type: 'task' },
          { id: 't-journal', text: 'Journal', type: 'task' },
        ],
      },
      { id: 't-email', text: 'Email sweep', type: 'task' },
      { id: 't-plan', text: "Review today's plan", type: 'task' },
    ],
  },
  {
    id: 'afternoon', name: 'Afternoon', color: '#3b82f6',
    items: [
      {
        id: 'b-deepwork', text: 'Deep work', type: 'block',
        children: [
          { id: 't-spec', text: 'Spec draft', type: 'task' },
          { id: 't-api', text: 'Sync API review', type: 'task' },
        ],
      },
      { id: 't-walk', text: 'Lunch walk', type: 'task' },
      { id: 't-plumber', text: 'Call plumber', type: 'task' },
      { id: 't-groceries', text: 'Grocery run', type: 'task' },
    ],
  },
  {
    id: 'evening', name: 'Evening', color: '#8b5cf6',
    items: [
      { id: 'b-gym', text: 'Gym', type: 'block' },
      { id: 't-dinner', text: 'Dinner prep', type: 'task' },
      { id: 't-read', text: 'Read 20 pages', type: 'task' },
      { id: 't-teeth', text: 'Wind down', type: 'task' },
      { id: 't-tomorrow', text: 'Lay out tomorrow', type: 'task' },
    ],
  },
]
