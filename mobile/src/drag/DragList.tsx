// Worklet-driven drag list over real CalendarItem bands — the M1a spike engine
// productionized: same UI-thread architecture (zero React renders mid-drag), slot
// hysteresis, render-generation guard, and post-render drag retirement; plus real row
// content (state circle, priority, times, collapse chevron) and tap interactions.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import Animated, {
  interpolateColor,
  runOnJS,
  scrollTo,
  useAnimatedRef,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useFrameCallback,
  useSharedValue,
  withSpring,
  type SharedValue,
} from 'react-native-reanimated'
import * as Haptics from 'expo-haptics'
import {
  buildCompact, flattenBands, formatTimeCompact, resolveDrop, spanLenAt,
  type Band, type DropTarget, type Row,
} from 'hissycal-shared'

export const ROW_H = 48
const INDENT = 22
const STACK_OFFSET = 9
const EDGE = 90
const MAX_SPEED = 14
const SPRING = { damping: 26, stiffness: 320, mass: 0.7 }
// W7 Things-style swipes: right = reschedule, left = enter multi-select.
const SWIPE_TRIGGER = 72

type Ctx = {
  activeStart: SharedValue<number>
  activeSpan: SharedValue<number>
  dragY: SharedValue<number>
  transY: SharedValue<number>
  transX: SharedValue<number>
  scrollY: SharedValue<number>
  scrollY0: SharedValue<number>
  slot: SharedValue<number>
  rawSlot: SharedValue<number>
  depthSV: SharedValue<number>
  stackT: SharedValue<number>
  dropping: SharedValue<number>
  compactSV: SharedValue<Row[]>
  targetSV: SharedValue<DropTarget | null>
  pinTop: SharedValue<boolean>
  startDepth: SharedValue<number>
  genSV: SharedValue<number>
  haptic: (k: 'pick' | 'tick' | 'drop') => void
  commit: (dragId: string, t: DropTarget) => void
}

export interface DragListProps {
  bands: Band[]
  onCommitDrop: (dragId: string, t: DropTarget) => void
  onPressRow: (id: string) => void
  onToggleState: (id: string) => void
  onToggleExpand: (id: string) => void
  // W7 multi-select: mode is active iff selectedIds is non-empty. In mode, text taps
  // toggle selection and drag/swipe gestures are disabled.
  selectedIds: string[]
  onToggleSelect: (id: string) => void
  onSwipeRight: (id: string) => void // Things: reschedule
  onSwipeLeft: (id: string) => void  // Things: enter multi-select with this item
  emptyHint?: string
}

export default function DragList({ bands, onCommitDrop, onPressRow, onToggleState, onToggleExpand, selectedIds, onToggleSelect, onSwipeRight, onSwipeLeft, emptyHint }: DragListProps) {
  const genRef = useRef(0)
  // Rows carry a render generation: any change to the bands (a drop commit, a sync
  // hydrate, an edit) bumps it, and drag math only applies while the drag's generation
  // matches — the flash-free-drop scheme from the M1a spike.
  const rows = useMemo(() => {
    genRef.current += 1
    return flattenBands(bands)
  }, [bands])
  const gen = genRef.current

  const activeStart = useSharedValue(-1)
  const activeSpan = useSharedValue(0)
  const dragY = useSharedValue(0)
  const transY = useSharedValue(0)
  const transX = useSharedValue(0)
  const scrollY = useSharedValue(0)
  const scrollY0 = useSharedValue(0)
  const slot = useSharedValue(-1)
  const rawSlot = useSharedValue(-1)
  const depthSV = useSharedValue(0)
  const stackT = useSharedValue(0)
  const dropping = useSharedValue(0)
  const compactSV = useSharedValue<Row[]>([])
  const targetSV = useSharedValue<DropTarget | null>(null)
  const pinTop = useSharedValue(false)
  const startDepth = useSharedValue(0)
  const genSV = useSharedValue(0)
  const viewportH = useSharedValue(0)
  const contentHSV = useSharedValue(0)

  const scrollRef = useAnimatedRef<Animated.ScrollView>()
  const onScroll = useAnimatedScrollHandler(e => { scrollY.value = e.contentOffset.y })

  const contentH = rows.length * ROW_H + 160
  useEffect(() => { contentHSV.value = contentH }, [contentH, contentHSV])

  const haptic = useCallback((k: 'pick' | 'tick' | 'drop') => {
    if (k === 'pick') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)
    else if (k === 'tick') Haptics.selectionAsync()
    else Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
  }, [])

  const commit = useCallback((dragId: string, t: DropTarget) => {
    onCommitDrop(dragId, t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onCommitDrop])

  // Retire a finished drag only after the post-drop render is in (its rows carry a newer
  // generation, so they already ignore the stale drag values).
  useEffect(() => {
    if (genSV.value === genRef.current) return
    activeStart.value = -1
    activeSpan.value = 0
    slot.value = -1
    rawSlot.value = -1
    dropping.value = 0
    targetSV.value = null
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows])

  const ctx: Ctx = useMemo(() => ({
    activeStart, activeSpan, dragY, transY, transX, scrollY, scrollY0, slot, rawSlot, depthSV,
    stackT, dropping, compactSV, targetSV, pinTop, startDepth, genSV, haptic, commit,
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [haptic, commit])

  useFrameCallback(() => {
    if (activeStart.value < 0 || dropping.value === 1) return
    const a = activeStart.value
    const y = a * ROW_H + transY.value + (scrollY.value - scrollY0.value)
    dragY.value = y

    const vpY = y - scrollY.value
    let dy = 0
    if (vpY < EDGE) dy = -Math.min(MAX_SPEED, (EDGE - vpY) * 0.3)
    else if (vpY > viewportH.value - EDGE - ROW_H) {
      dy = Math.min(MAX_SPEED, (vpY - (viewportH.value - EDGE - ROW_H)) * 0.3)
    }
    if (dy !== 0) {
      const max = Math.max(0, contentHSV.value - viewportH.value)
      const ny = Math.min(Math.max(scrollY.value + dy, 0), max)
      if (ny !== scrollY.value) scrollTo(scrollRef, 0, ny, false)
    }

    const compact = compactSV.value
    if (compact.length === 0) return
    const wantDepth = Math.max(0, Math.min(1, startDepth.value + Math.round(transX.value / INDENT)))
    // Slot hysteresis (M1a): the raw slot flips only once the card moves 0.15 rows past
    // a boundary, so a release-instant flicker can't land the drop outside the visible gap.
    let raw = rawSlot.value
    if (y < (raw - 0.65) * ROW_H || y > (raw + 0.65) * ROW_H) raw = Math.round(y / ROW_H)
    rawSlot.value = raw
    const t = resolveDrop(compact, raw, wantDepth, pinTop.value)
    if (slot.value >= 0 && t.slot !== slot.value) runOnJS(haptic)('tick')
    slot.value = t.slot
    depthSV.value = t.depth
    targetSV.value = t
  })

  return (
    <View style={styles.fill} onLayout={e => { viewportH.value = e.nativeEvent.layout.height }}>
      <Animated.ScrollView
        ref={scrollRef}
        onScroll={onScroll}
        scrollEventThrottle={16}
        contentContainerStyle={{ height: contentH }}
        keyboardShouldPersistTaps="handled"
      >
        {rows.map((row, i) => (
          <RowView
            key={row.id} row={row} index={i} rows={rows} gen={gen} ctx={ctx}
            onPressRow={onPressRow} onToggleState={onToggleState} onToggleExpand={onToggleExpand}
            selectMode={selectedIds.length > 0} selected={selectedIds.includes(row.id)}
            onToggleSelect={onToggleSelect} onSwipeRight={onSwipeRight} onSwipeLeft={onSwipeLeft}
          />
        ))}
        {rows.every(r => r.kind === 'division') && !!emptyHint && (
          <Text style={[styles.emptyHint, { top: rows.length * ROW_H + 24 }]}>{emptyHint}</Text>
        )}
      </Animated.ScrollView>
    </View>
  )
}

function RowView({ row, index, rows, gen, ctx, onPressRow, onToggleState, onToggleExpand, selectMode, selected, onToggleSelect, onSwipeRight, onSwipeLeft }: {
  row: Row; index: number; rows: Row[]; gen: number; ctx: Ctx
  onPressRow: (id: string) => void
  onToggleState: (id: string) => void
  onToggleExpand: (id: string) => void
  selectMode: boolean
  selected: boolean
  onToggleSelect: (id: string) => void
  onSwipeRight: (id: string) => void
  onSwipeLeft: (id: string) => void
}) {
  const span = useMemo(() => (row.kind === 'item' ? spanLenAt(rows, index) : 1), [rows, index, row.kind])
  const compact = useMemo(() => buildCompact(rows, index, span), [rows, index, span])
  const isPinnedTop = row.type === 'block' // blocks are top-level structures

  const pan = useMemo(() => Gesture.Pan()
    .enabled(!selectMode)
    .activateAfterLongPress(230)
    .shouldCancelWhenOutside(false)
    .onStart(() => {
      ctx.genSV.value = gen
      ctx.activeStart.value = index
      ctx.activeSpan.value = span
      ctx.transY.value = 0
      ctx.transX.value = 0
      ctx.scrollY0.value = ctx.scrollY.value
      ctx.dragY.value = index * ROW_H
      ctx.compactSV.value = compact
      ctx.pinTop.value = isPinnedTop
      ctx.startDepth.value = Math.min(row.depth, 1)
      ctx.dropping.value = 0
      ctx.rawSlot.value = index
      const t0 = resolveDrop(compact, index, Math.min(row.depth, 1), isPinnedTop)
      ctx.slot.value = t0.slot
      ctx.depthSV.value = t0.depth
      ctx.targetSV.value = t0
      ctx.stackT.value = 0
      ctx.stackT.value = withSpring(1, SPRING)
      runOnJS(ctx.haptic)('pick')
    })
    .onUpdate(e => {
      ctx.transY.value = e.translationY
      ctx.transX.value = e.translationX
    })
    .onFinalize(() => {
      if (ctx.activeStart.value !== index || ctx.dropping.value === 1 || ctx.genSV.value !== gen) return
      const t = ctx.targetSV.value
      if (!t) return
      ctx.dropping.value = 1
      ctx.stackT.value = withSpring(0, SPRING)
      ctx.depthSV.value = t.depth
      runOnJS(ctx.haptic)('drop')
      ctx.dragY.value = withSpring(t.slot * ROW_H, SPRING, () => {
        runOnJS(ctx.commit)(row.id, t)
      })
    }), [index, span, compact, isPinnedTop, row.id, row.depth, gen, ctx, selectMode])

  // W7 horizontal swipe (races the long-press drag; whichever activates first wins).
  // The card follows the finger; past the trigger the edge hint lights up and release
  // fires the action. failOffsetY hands vertical movement to the ScrollView; the
  // activation offset must stay ≤10 or the scroll view's own pan (~10pt) claims the
  // touches first and the swipe gets cancelled before it can activate.
  const swipeX = useSharedValue(0)
  const swipeArmed = useSharedValue(0) // -1 left, 1 right, 0 none — for the tick haptic
  const swipe = useMemo(() => Gesture.Pan()
    .enabled(!selectMode)
    .activeOffsetX([-10, 10])
    .failOffsetY([-10, 10])
    .onUpdate(e => {
      swipeX.value = e.translationX
      const armed = e.translationX > SWIPE_TRIGGER ? 1 : e.translationX < -SWIPE_TRIGGER ? -1 : 0
      if (armed !== swipeArmed.value) {
        swipeArmed.value = armed
        if (armed !== 0) runOnJS(ctx.haptic)('tick')
      }
    })
    .onEnd(e => {
      if (e.translationX > SWIPE_TRIGGER) runOnJS(onSwipeRight)(row.id)
      else if (e.translationX < -SWIPE_TRIGGER) runOnJS(onSwipeLeft)(row.id)
    })
    .onFinalize(() => {
      swipeArmed.value = 0
      swipeX.value = withSpring(0, SPRING)
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }), [selectMode, row.id, onSwipeRight, onSwipeLeft, ctx])

  const rowGesture = useMemo(() => Gesture.Race(swipe, pan), [swipe, pan])

  const swipeStyle = useAnimatedStyle(() => ({ transform: [{ translateX: swipeX.value }] }))
  // The hints occupy exactly the strip the card has vacated (the card itself is
  // transparent at rest, so a full-width backdrop would bleed through it).
  const hintScheduleStyle = useAnimatedStyle(() => ({
    width: Math.max(0, swipeX.value - 6),
    opacity: swipeX.value > SWIPE_TRIGGER ? 1 : 0.55,
  }))
  const hintSelectStyle = useAnimatedStyle(() => ({
    width: Math.max(0, -swipeX.value - 6),
    opacity: -swipeX.value > SWIPE_TRIGGER ? 1 : 0.55,
  }))

  const indent = Math.min(row.depth, 4) * INDENT

  const aStyle = useAnimatedStyle(() => {
    const a = ctx.activeStart.value
    const spanN = ctx.activeSpan.value
    const active = a >= 0 && ctx.genSV.value === gen
    const inSpan = active && index >= a && index < a + spanN
    if (inSpan) {
      const k = index - a
      const mix = ROW_H + (STACK_OFFSET - ROW_H) * ctx.stackT.value
      return {
        top: ctx.dragY.value + k * mix,
        left: withSpring(ctx.depthSV.value * INDENT, SPRING),
        zIndex: 100 - k,
        transform: [{ scale: 1 + (k === 0 ? 0.03 : -0.05) * ctx.stackT.value }],
        shadowOpacity: (k === 0 ? 0.4 : 0.25) * ctx.stackT.value,
        elevation: 8 * ctx.stackT.value,
      }
    }
    const j = active && index > a ? index - spanN : index
    const gap = active && ctx.slot.value >= 0 && j >= ctx.slot.value ? spanN * ROW_H : 0
    const top = j * ROW_H + gap
    return {
      top: active ? withSpring(top, SPRING) : top,
      left: indent,
      zIndex: 0,
      transform: [{ scale: 1 }],
      shadowOpacity: 0,
      elevation: 0,
    }
  })

  const cardStyle = useAnimatedStyle(() => {
    const a = ctx.activeStart.value
    const active = a >= 0 && ctx.genSV.value === gen
    const inSpan = active && index >= a && index < a + ctx.activeSpan.value
    const t = inSpan ? ctx.stackT.value : 0
    return { backgroundColor: interpolateColor(t, [0, 1], ['rgba(48,48,60,0)', 'rgba(48,48,60,1)']) }
  })

  const done = row.state === 'done'
  const cancelled = row.state === 'cancelled'
  const doing = row.state === 'doing'
  const timeLabel = row.startTime
    ? formatTimeCompact(row.startTime) + (row.endTime ? `–${formatTimeCompact(row.endTime)}` : '')
    : row.endTime ? `–${formatTimeCompact(row.endTime)}` : ''

  const content =
    row.kind === 'division' ? (
      <View style={styles.divisionRow}>
        <Text style={[styles.divisionLabel, { color: row.color }]}>{row.text.toUpperCase()}</Text>
        <View style={[styles.divisionRule, { backgroundColor: row.color }]} />
      </View>
    ) : (
      <View style={styles.itemRow}>
        {row.type === 'block' ? (
          <View style={[styles.blockBar, { backgroundColor: row.color }]} />
        ) : row.type === 'note' ? (
          <View style={styles.noteDash} />
        ) : (
          <Pressable hitSlop={10} onPress={() => onToggleState(row.id)}>
            <View style={[styles.bullet, done && styles.bulletDone, doing && styles.bulletDoing, cancelled && styles.bulletCancelled]}>
              {done && <Text style={styles.bulletCheck}>✓</Text>}
              {cancelled && <Text style={styles.bulletCheck}>×</Text>}
              {doing && <View style={styles.bulletDot} />}
            </View>
          </Pressable>
        )}
        {(row.priority ?? 0) > 0 && (
          <Text style={styles.priority}>{'!'.repeat(row.priority ?? 0)}</Text>
        )}
        <Pressable style={styles.textPress} onPress={() => (selectMode ? onToggleSelect(row.id) : onPressRow(row.id))}>
          <Text
            numberOfLines={1}
            style={[
              row.type === 'block' ? styles.blockText : styles.taskText,
              (done || cancelled) && styles.doneText,
            ]}
          >
            {row.text || ' '}
          </Text>
        </Pressable>
        {!!timeLabel && <Text style={styles.time}>{timeLabel}</Text>}
        {row.childCount > 0 && (
          <Pressable hitSlop={8} onPress={() => onToggleExpand(row.id)}>
            <Text style={styles.chevron}>{row.collapsed ? '▸' : '▾'}</Text>
          </Pressable>
        )}
      </View>
    )

  const body = (
    <Animated.View style={[styles.rowOuter, aStyle]}>
      <Animated.View style={[styles.swipeHint, styles.swipeHintSchedule, hintScheduleStyle]}>
        <Text style={[styles.swipeHintText, styles.swipeHintTextLeft]}>Schedule</Text>
      </Animated.View>
      <Animated.View style={[styles.swipeHint, styles.swipeHintSelect, hintSelectStyle]}>
        <Text style={[styles.swipeHintText, styles.swipeHintTextRight]}>Select</Text>
      </Animated.View>
      <Animated.View style={swipeStyle}>
        <Animated.View style={[styles.card, cardStyle, selected && styles.cardSelected]}>{content}</Animated.View>
      </Animated.View>
    </Animated.View>
  )

  if (row.kind !== 'item') {
    return <Animated.View style={[styles.rowOuter, aStyle]}><View style={styles.card}>{content}</View></Animated.View>
  }
  return <GestureDetector gesture={rowGesture}>{body}</GestureDetector>
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  rowOuter: {
    position: 'absolute',
    right: 0,
    height: ROW_H,
    justifyContent: 'center',
    paddingHorizontal: 6,
    shadowColor: '#000',
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 8 },
  },
  card: {
    height: ROW_H - 6,
    borderRadius: 10,
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  cardSelected: {
    backgroundColor: 'rgba(122,155,255,0.14)',
    borderWidth: 1,
    borderColor: '#7a9bff',
  },
  swipeHint: {
    position: 'absolute',
    top: 3,
    bottom: 3,
    borderRadius: 10,
    justifyContent: 'center',
    overflow: 'hidden',
  },
  swipeHintSchedule: { left: 6, backgroundColor: '#2b3350' },
  swipeHintSelect: { right: 6, backgroundColor: '#3a2f55' },
  swipeHintText: { position: 'absolute', top: 12, color: '#d9d9e0', fontSize: 13, fontWeight: '700' },
  swipeHintTextLeft: { left: 14 },
  swipeHintTextRight: { right: 14 },
  divisionRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  divisionLabel: { fontSize: 12, fontWeight: '700', letterSpacing: 1.2 },
  divisionRule: { flex: 1, height: StyleSheet.hairlineWidth, opacity: 0.5 },
  itemRow: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  bullet: {
    width: 20, height: 20, borderRadius: 10,
    borderWidth: 1.5, borderColor: '#6b6b76',
    alignItems: 'center', justifyContent: 'center',
  },
  bulletDone: { backgroundColor: '#3fbf7f', borderColor: '#3fbf7f' },
  // Doing = a dot in a circle (old-web style, K 2026-09-09)
  bulletDoing: { borderColor: '#e8b84a' },
  bulletDot: { width: 9, height: 9, borderRadius: 4.5, backgroundColor: '#e8b84a' },
  bulletCancelled: { borderColor: '#55555f' },
  bulletCheck: { color: '#101014', fontSize: 12, fontWeight: '800', lineHeight: 14 },
  noteDash: { width: 12, height: 2, borderRadius: 1, backgroundColor: '#6b6b76', marginHorizontal: 4 },
  blockBar: { width: 4, height: 24, borderRadius: 2 },
  priority: { color: '#ff7a6b', fontSize: 14, fontWeight: '800' },
  textPress: { flex: 1 },
  blockText: { color: '#f0f0f4', fontSize: 16, fontWeight: '600' },
  taskText: { color: '#d9d9e0', fontSize: 16 },
  doneText: { color: '#6b6b76', textDecorationLine: 'line-through' },
  time: { color: '#8a8a94', fontSize: 12, fontVariant: ['tabular-nums'] },
  chevron: { color: '#6b6b76', fontSize: 13, width: 16, textAlign: 'center' },
  emptyHint: { position: 'absolute', alignSelf: 'center', color: '#55555f', fontSize: 14 },
})
