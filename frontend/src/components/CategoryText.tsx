import { matchCategoryPrefix, divisionBg, type CategoryConfig } from '../utils'

// Renders item text with a leading category shortcode wrapped in a colored pill.
// Display-only: the shortcode stays literal in item.text (navigable/editable like normal
// text); editing falls back to the raw <input>. Plain text when no category prefix matches.
export default function CategoryText({ text, categories }: { text: string; categories: CategoryConfig[] }) {
  const m = matchCategoryPrefix(text, categories)
  if (!m) return <>{text}</>
  return (
    <>
      <span
        className="inline-block rounded px-1 font-semibold align-baseline"
        style={{ backgroundColor: divisionBg(m.category.color), color: m.category.color }}
        title={m.category.name}
      >
        {m.category.shortcode}
      </span>
      {' '}{m.rest}
    </>
  )
}
