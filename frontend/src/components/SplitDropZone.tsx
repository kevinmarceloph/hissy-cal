import { useDroppable } from '@dnd-kit/core'

interface Props {
  slotId: string
  slotData: Record<string, unknown>
  nestItemId?: string
}

export default function SplitDropZone({ slotId, slotData, nestItemId }: Props) {
  const { isOver: isSlotOver, setNodeRef: setSlotRef } = useDroppable({
    id: slotId,
    data: slotData,
  })
  const { isOver: isNestOver, setNodeRef: setNestRef } = useDroppable({
    id: nestItemId ? `nest-${nestItemId}` : `__no-nest-${slotId}`,
    data: nestItemId ? { type: 'nest', parentId: nestItemId } : {},
    disabled: !nestItemId,
  })

  return (
    <div
      className="flex my-0.5 text-xs select-none"
      style={{ height: 20, paddingLeft: 76, paddingRight: 12 }}
    >
      <div
        ref={setSlotRef}
        className={`flex-1 flex items-center justify-center border-2 border-dashed transition-colors ${
          nestItemId ? 'rounded-l' : 'rounded'
        } ${
          isSlotOver
            ? 'border-indigo-400 bg-indigo-50 text-indigo-500'
            : 'border-slate-200 text-slate-300'
        }`}
      >
        beside
      </div>
      {nestItemId && (
        <div
          ref={setNestRef}
          className={`w-16 flex items-center justify-center border-2 border-l-0 border-dashed rounded-r transition-colors ${
            isNestOver
              ? 'border-violet-400 bg-violet-50 text-violet-500'
              : 'border-slate-200 text-slate-300'
          }`}
        >
          inside
        </div>
      )}
    </div>
  )
}
