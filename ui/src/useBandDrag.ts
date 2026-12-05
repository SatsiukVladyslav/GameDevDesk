import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from 'react'

export type Band = { axis: 'row' | 'column'; index: number }
type Drag = Band & { target: number; size: number; offset: number; marker: number }

export function moved<T>(items: T[], from: number, to: number): T[] {
  const result = items.slice()
  const [item] = result.splice(from, 1)
  result.splice(to, 0, item)
  return result
}

export function useBandDrag(grid: RefObject<HTMLTableElement | null>, commit: (band: Band, target: number) => void) {
  const [drag, setDrag] = useState<Drag | null>(null)
  const stop = useRef<(() => void) | null>(null)
  useEffect(() => () => stop.current?.(), [])

  function begin(event: ReactPointerEvent<HTMLButtonElement>, band: Band) {
    if (!event.isPrimary || event.button !== 0 || stop.current) return
    const table = grid.current!
    const viewport = table.closest<HTMLElement>('.grid-scroll')!
    const trigger = event.currentTarget
    const pointerId = event.pointerId
    const vertical = band.axis === 'row'
    const origin = vertical ? event.clientY : event.clientX
    const startKey = vertical ? 'top' : 'left'
    const sizeKey = vertical ? 'height' : 'width'
    const base = table.getBoundingClientRect()[startKey]
    const elements = vertical ? Array.from(table.rows) : Array.from(table.rows[0].cells)
    const bands = elements.map(el => {
      const rect = el.getBoundingClientRect()
      return { start: rect[startKey] - base, size: rect[sizeKey] }
    })
    const source = bands[band.index]
    const grip = origin - base - source.start
    let coordinate = origin
    let target = band.index
    let lifted = false
    let frame = 0
    let previousOffset = NaN

    function update() {
      const position = coordinate - table.getBoundingClientRect()[startKey]
      const last = bands[bands.length - 1]
      const start = Math.max(bands[0].start, Math.min(last.start + last.size - source.size, position - grip))
      target = band.index
      while (target + 1 < bands.length && position >= bands[target + 1].start + bands[target + 1].size / 2) target++
      while (target > 0 && position < bands[target - 1].start + bands[target - 1].size / 2) target--
      const marker = bands[target].start + (target > band.index ? bands[target].size - source.size : 0)
      setDrag({ ...band, target, size:source.size, offset:start-source.start, marker })
    }
    function tick() {
      const rect = viewport.getBoundingClientRect()
      const distance = coordinate - rect[startKey]
      const reach = rect[sizeKey]
      const step = distance < 36 ? -Math.min(16,(36-distance)/2) :
        distance > reach-36 ? Math.min(16,(distance-reach+36)/2) : 0
      if (vertical) viewport.scrollTop += step
      else viewport.scrollLeft += step
      const offset = vertical ? viewport.scrollTop : viewport.scrollLeft
      if (offset !== previousOffset) { update(); previousOffset = offset }
      frame = requestAnimationFrame(tick)
    }
    function move(e: PointerEvent) {
      if (e.pointerId !== pointerId) return
      coordinate = vertical ? e.clientY : e.clientX
      if (!lifted) {
        if (Math.abs(coordinate-origin) < 5) return
        lifted = true
        frame = requestAnimationFrame(tick)
      }
      update()
    }
    function end() {
      stop.current = null
      cancelAnimationFrame(frame)
      trigger.removeEventListener('pointermove',move)
      trigger.removeEventListener('pointerup',release)
      trigger.removeEventListener('pointercancel',end)
      trigger.removeEventListener('lostpointercapture',end)
      window.removeEventListener('blur',end)
      window.removeEventListener('keydown',key,true)
      if (trigger.hasPointerCapture(pointerId)) trigger.releasePointerCapture(pointerId)
      setDrag(null)
    }
    function release(e: PointerEvent) {
      if (e.pointerId !== pointerId) return
      if (lifted) { coordinate = vertical ? e.clientY : e.clientX; update() }
      end()
      commit(band,target)
    }
    function key(e: KeyboardEvent) { if (e.key === 'Escape') { e.preventDefault(); end() } }
    trigger.setPointerCapture(pointerId)
    stop.current = end
    trigger.addEventListener('pointermove',move)
    trigger.addEventListener('pointerup',release)
    trigger.addEventListener('pointercancel',end)
    trigger.addEventListener('lostpointercapture',end)
    window.addEventListener('blur',end)
    window.addEventListener('keydown',key,true)
  }
  return { drag, begin }
}
