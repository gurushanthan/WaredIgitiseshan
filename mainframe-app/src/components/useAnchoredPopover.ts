import { useLayoutEffect, useState, type CSSProperties, type RefObject } from 'react'

export function useAnchoredPopover(
  open: boolean,
  anchorRef: RefObject<HTMLElement | null>,
  popoverRef: RefObject<HTMLElement | null>,
): CSSProperties {
  const [style, setStyle] = useState<CSSProperties>({ position: 'fixed', visibility: 'hidden' })

  useLayoutEffect(() => {
    if (!open) return
    let frame = 0
    const place = () => {
      const anchor = anchorRef.current
      const popover = popoverRef.current
      if (!anchor || !popover) return
      const rect = anchor.getBoundingClientRect()
      const margin = 12
      const maxWidth = Math.max(240, window.innerWidth - margin * 2)
      const width = Math.min(365, maxWidth, Math.max(320, rect.width))
      const left = Math.max(margin, Math.min(rect.left, window.innerWidth - width - margin))
      const maxHeight = Math.max(160, window.innerHeight - margin * 2)
      const height = Math.min(popover.scrollHeight, maxHeight)
      const below = rect.bottom + 8
      const above = rect.top - height - 8
      const top = below + height <= window.innerHeight - margin
        ? below
        : above >= margin ? above : Math.max(margin, window.innerHeight - height - margin)
      setStyle({ position: 'fixed', top, left, width, maxHeight, visibility: 'visible' })
    }
    place()
    frame = requestAnimationFrame(place)
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
    }
  }, [open, anchorRef, popoverRef])

  return style
}
