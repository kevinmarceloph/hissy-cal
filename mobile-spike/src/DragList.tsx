// M1a drag-feel spike: nested tree drag driven entirely by Reanimated worklets.
// Rows are absolutely positioned; during a drag no React render happens at all —
// pickup, gap-opening, re-parent preview, auto-scroll, and the drop spring run on
// the UI thread. React state is only touched once, on commit.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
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
  applyDrop, buildCompact, flatten, resolveDrop, spanLenAt,
  type Division, type DropTarget, type Row,
} from './logic'

const ROW_H = 46
const INDENT = 26
const H_PAD = 16
const STACK_OFFSET = 9 // stacked-pile spacing for children of a dragged block
const EDGE = 90 // auto-scroll edge zone
const MAX_SPEED = 14 // auto-scroll pt/frame
const SPRING = { damping: 26, stiffness: 320, mass: 0.7 }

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
  draggedIsParent: SharedValue<boolean>
  startDepth: SharedValue<number>
  genSV: SharedValue<number>
  haptic: (k: 'pick' | 'tick' | 'drop') => void
  commit: (dragId: string, t: DropTarget) => void
}

export default function DragList({ initial }: { initial: Division[] }) {
  const [divs, setDivs] = useState<Division[]>(() => JSON.parse(JSON.stringify(initial)))
  const rows = useMemo(() => flatten(divs), [divs])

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
  const draggedIsParent = useSharedValue(false)
  const startDepth = useSharedValue(0)
  const viewportH = useSharedValue(0)
  const contentHSV = useSharedValue(0)
  // Render generation, bumped on every commit. Styles apply drag math only when
  // the generation the drag started in matches the rendered rows — so the first
  // post-commit render deterministically uses idle layout (which equals the
  // sprung landing positions exactly) instead of flashing stale drag positions.
  const genSV = useSharedValue(0)
  const genRef = useRef(0)

  const scrollRef = useAnimatedRef<Animated.ScrollView>()
  const onScroll = useAnimatedScrollHandler(e => { scrollY.value = e.contentOffset.y })

  const contentH = rows.length * ROW_H + 140
  useEffect(() => { contentHSV.value = contentH }, [contentH, contentHSV])

  const haptic = useCallback((k: 'pick' | 'tick' | 'drop') => {
    if (k === 'pick') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)
    else if (k === 'tick') Haptics.selectionAsync()
    else Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
  }, [])

  // Commit only bumps the generation and lands the new order. The drag shared
  // values are NOT reset here: until React's re-render mounts, the old rows are
  // still on screen and must keep their (landed) drag positions — resetting
  // early made them repaint at stale idle indexes for a frame (visible flash).
  const commit = useCallback((dragId: string, t: DropTarget) => {
    genRef.current += 1
    setDivs(d => applyDrop(d, dragId, t))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Retire the finished drag only after the post-drop render is in. The new
  // rows already ignore the stale drag values via the generation guard, so this
  // is invisible; the guard also protects a drag begun in the new generation.
  useEffect(() => {
    if (genSV.value === genRef.current) return
    activeStart.value = -1
    activeSpan.value = 0
    slot.value = -1
    rawSlot.value = -1
    dropping.value = 0
    targetSV.value = null
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [divs])

  const ctx: Ctx = useMemo(() => ({
    activeStart, activeSpan, dragY, transY, transX, scrollY, scrollY0, slot, rawSlot, depthSV,
    stackT, dropping, compactSV, targetSV, draggedIsParent, startDepth, genSV, haptic, commit,
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [haptic, commit])

  // Per-frame: follow the finger (even while auto-scrolling with a still finger),
  // drive edge auto-scroll, and re-resolve the drop target.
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
    // Slot hysteresis: keep the current raw slot until the card decisively
    // crosses a row boundary (0.15 rows past it). Without this, the thumb's
    // final micro-movement on release could flip the target one row past the
    // visible gap, making the drop land where a neighbor row still was — the
    // two then springed past each other (the neighbor hidden behind the opaque
    // card), which read as a text-swap flash.
    let raw = rawSlot.value
    if (y < (raw - 0.65) * ROW_H || y > (raw + 0.65) * ROW_H) raw = Math.round(y / ROW_H)
    rawSlot.value = raw
    const t = resolveDrop(compact, raw, wantDepth, draggedIsParent.value)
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
      >
        {rows.map((row, i) => (
          <RowView key={row.id} row={row} index={i} rows={rows} gen={genRef.current} ctx={ctx} />
        ))}
      </Animated.ScrollView>
    </View>
  )
}

function RowView(
  { row, index, rows, gen, ctx }:
  { row: Row; index: number; rows: Row[]; gen: number; ctx: Ctx },
) {
  const span = useMemo(
    () => (row.kind === 'item' ? spanLenAt(rows, index) : 1),
    [rows, index, row.kind],
  )
  const compact = useMemo(() => buildCompact(rows, index, span), [rows, index, span])
  const isParent = row.type === 'block' // blocks stay top-level, and carry their subtree

  const pan = useMemo(() => Gesture.Pan()
    .activateAfterLongPress(220)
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
      ctx.draggedIsParent.value = isParent
      ctx.startDepth.value = row.depth
      ctx.dropping.value = 0
      ctx.rawSlot.value = index
      const t0 = resolveDrop(compact, index, row.depth, isParent)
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
      // Runs on end AND cancel — anything that terminates an active drag drops it.
      if (ctx.activeStart.value !== index || ctx.dropping.value === 1) return
      const t = ctx.targetSV.value
      if (!t) return
      ctx.dropping.value = 1
      ctx.stackT.value = withSpring(0, SPRING)
      ctx.depthSV.value = t.depth
      runOnJS(ctx.haptic)('drop')
      ctx.dragY.value = withSpring(t.slot * ROW_H, SPRING, () => {
        runOnJS(ctx.commit)(row.id, t)
      })
    }), [index, span, compact, isParent, row.id, row.depth, gen, ctx])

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
      left: row.depth * INDENT,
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
    return { backgroundColor: interpolateColor(t, [0, 1], ['rgba(44,44,54,0)', 'rgba(48,48,60,1)']) }
  })

  const content =
    row.kind === 'division' ? (
      <View style={styles.divisionRow}>
        <Text style={[styles.divisionLabel, { color: row.color }]}>{row.text.toUpperCase()}</Text>
        <View style={[styles.divisionRule, { backgroundColor: row.color }]} />
      </View>
    ) : row.type === 'block' ? (
      <View style={styles.itemRow}>
        <View style={[styles.blockBar, { backgroundColor: row.color }]} />
        <Text style={styles.blockText} numberOfLines={1}>{row.text}</Text>
        {row.childCount > 0 && (
          <View style={styles.countChip}><Text style={styles.countChipText}>{row.childCount}</Text></View>
        )}
      </View>
    ) : (
      <View style={styles.itemRow}>
        <View style={styles.bullet} />
        <Text style={styles.taskText} numberOfLines={1}>{row.text}</Text>
      </View>
    )

  const body = (
    <Animated.View style={[styles.rowOuter, aStyle]}>
      <Animated.View style={[styles.card, cardStyle]}>{content}</Animated.View>
    </Animated.View>
  )

  if (row.kind !== 'item') return body
  return <GestureDetector gesture={pan}>{body}</GestureDetector>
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
    paddingHorizontal: H_PAD - 6,
  },
  divisionRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  divisionLabel: { fontSize: 12, fontWeight: '700', letterSpacing: 1.2 },
  divisionRule: { flex: 1, height: StyleSheet.hairlineWidth, opacity: 0.5 },
  itemRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  bullet: {
    width: 9, height: 9, borderRadius: 5,
    borderWidth: 1.5, borderColor: '#6b6b76',
  },
  blockBar: { width: 4, height: 22, borderRadius: 2 },
  blockText: { color: '#f0f0f4', fontSize: 16, fontWeight: '600', flexShrink: 1 },
  taskText: { color: '#d9d9e0', fontSize: 16, flexShrink: 1 },
  countChip: {
    backgroundColor: '#3a3a46', borderRadius: 8, minWidth: 20, height: 18,
    alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5,
  },
  countChipText: { color: '#b9b9c4', fontSize: 11, fontWeight: '700' },
})
