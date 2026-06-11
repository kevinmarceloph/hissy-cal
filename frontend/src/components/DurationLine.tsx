// Colored vertical bar that spans the full visual height of the item row.
// Height is driven by the gutter div stretching to its siblings, not by time math.
// The resize handle sits at the bottom of the line.

export const LINE_WIDTH = 6
export const BULLET_SIZE = 16  // bullet/checkbox size — kept large enough to tap comfortably
export const LINE_GAP = 5
export const LINE_STRIDE = LINE_WIDTH + LINE_GAP   // 11 px per offset level
export const GUTTER_WIDTH = 52
export const MENU_COL_WIDTH = 28   // narrow left column holding only the ⋯ menu (time moved to the right)
export const ICON_AREA_W = 16      // expand/add-child button width (menu lives in the left column)
export const ITEM_GAP = 4          // gap-1 between icon area and bullet (bullet→text uses gap-2)
export const DEPTH_INDENT = 36     // px per nesting level; must be > ICON_AREA_W+ITEM_GAP+BULLET_SIZE/2 so connector line stays left of child's icon

interface Props {
  color: string
  offsetIndex: number
  isDone: boolean
  // Time labels for items >= 1hr
  startLabel?: string
  endLabel?: string
  // Optional dashed ghost extension for resize preview (in px above/below the line)
  ghostExtensionPx?: number
  onResizeStart?: (e: React.MouseEvent) => void
}

export default function DurationLine({
  color,
  offsetIndex,
  isDone,
  startLabel,
  endLabel,
  ghostExtensionPx,
  onResizeStart,
}: Props) {
  const left = offsetIndex * LINE_STRIDE
  const lineColor = isDone ? '#cbd5e1' : color
  const labelColor = isDone ? '#cbd5e1' : color
  // Labels sit to the right of the line; only show when no offset overlap
  const labelLeft = left + LINE_WIDTH + 3

  return (
    <>
      {/* Main line — fills full gutter height via absolute inset */}
      <div
        className="absolute rounded-full transition-colors duration-100"
        style={{
          left,
          top: 4,
          bottom: 4,
          width: LINE_WIDTH,
          backgroundColor: lineColor,
          opacity: isDone ? 0.5 : 1,
          zIndex: 10 - offsetIndex,
        }}
      />

      {/* Start time label at top of line */}
      {startLabel && (
        <div
          className="absolute pointer-events-none tabular-nums select-none"
          style={{
            left: labelLeft,
            top: 4,
            fontSize: 9,
            lineHeight: '12px',
            color: labelColor,
            opacity: isDone ? 0.5 : 0.8,
            whiteSpace: 'nowrap',
            zIndex: 10 - offsetIndex,
          }}
        >
          {startLabel}
        </div>
      )}

      {/* End time label at bottom of line */}
      {endLabel && (
        <div
          className="absolute pointer-events-none tabular-nums select-none"
          style={{
            left: labelLeft,
            bottom: 4,
            fontSize: 9,
            lineHeight: '12px',
            color: labelColor,
            opacity: isDone ? 0.5 : 0.8,
            whiteSpace: 'nowrap',
            zIndex: 10 - offsetIndex,
            transform: 'translateY(100%)',
          }}
        >
          {endLabel}
        </div>
      )}

      {/* Dashed ghost extension below the line during resize */}
      {ghostExtensionPx != null && ghostExtensionPx > 0 && (
        <div
          className="absolute pointer-events-none rounded-full"
          style={{
            left,
            bottom: 4 - ghostExtensionPx,
            width: LINE_WIDTH,
            height: ghostExtensionPx,
            background: `repeating-linear-gradient(to bottom, ${color} 0px, ${color} 3px, transparent 3px, transparent 7px)`,
            opacity: 0.45,
            zIndex: 10 - offsetIndex,
          }}
        />
      )}

      {/* Resize handle at the very bottom of the gutter */}
      {onResizeStart && !isDone && (
        <div
          className="absolute group/handle cursor-ns-resize"
          style={{
            left: left - 4,
            bottom: 0,
            width: LINE_WIDTH + 8,
            height: 12,
            zIndex: 20,
          }}
          onMouseDown={e => { e.stopPropagation(); e.preventDefault(); onResizeStart(e) }}
        >
          <div
            className="absolute rounded-full opacity-0 group-hover/handle:opacity-100 transition-opacity"
            style={{
              left: 4,
              top: 3,
              width: LINE_WIDTH,
              height: 6,
              backgroundColor: color,
              filter: 'brightness(0.65)',
            }}
          />
        </div>
      )}
    </>
  )
}
