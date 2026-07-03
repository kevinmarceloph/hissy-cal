import { useEffect, useRef, useState } from 'react'

// Pull-to-refresh: drag distance (px) past which release triggers a refresh, and the
// max travel of the (damped) indicator.
export const PULL_TRIGGER = 60
export const PULL_MAX = 110

// Pull-to-refresh on a scroll container. Native (non-passive) touch listeners so we can
// preventDefault the rubber-band only while actually pulling down from the top. Skipped
// during a drag (`disabled`) so it never competes with dnd-kit. Returns the current pull
// distance for the indicator.
export function usePullToRefresh(
  containerRef: React.RefObject<HTMLDivElement | null>,
  onRefresh: (() => void) | undefined,
  disabled: boolean,
): number {
  const [pull, setPull] = useState(0)
  const pullRef = useRef(0)
  useEffect(() => {
    const el = containerRef.current
    if (!el || !onRefresh) return
    let startY = 0
    let pulling = false
    const setPullDistance = (v: number) => { pullRef.current = v; setPull(v) }

    function onTouchStart(e: TouchEvent) {
      pulling = !disabled && el!.scrollTop <= 0 && e.touches.length === 1
      if (pulling) startY = e.touches[0].clientY
    }
    function onTouchMove(e: TouchEvent) {
      if (!pulling) return
      const dy = e.touches[0].clientY - startY
      if (dy <= 0 || el!.scrollTop > 0) { pulling = false; setPullDistance(0); return }
      e.preventDefault()  // lead with our indicator instead of the rubber-band
      setPullDistance(Math.min(dy * 0.5, PULL_MAX))
    }
    function onTouchEnd() {
      if (!pulling) return
      pulling = false
      if (pullRef.current >= PULL_TRIGGER) onRefresh!()
      setPullDistance(0)
    }
    el.addEventListener('touchstart', onTouchStart, { passive: true })
    el.addEventListener('touchmove', onTouchMove, { passive: false })
    el.addEventListener('touchend', onTouchEnd)
    return () => {
      el.removeEventListener('touchstart', onTouchStart)
      el.removeEventListener('touchmove', onTouchMove)
      el.removeEventListener('touchend', onTouchEnd)
    }
  }, [containerRef, disabled, onRefresh])
  return pull
}
