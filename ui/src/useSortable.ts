import { useLayoutEffect, useRef, useState, type MouseEvent, type PointerEvent as ReactPointerEvent } from 'react'

export type SortSlot = {group: string; before: string | null}
type Drag = {id: string; kind: string; source: SortSlot; target: SortSlot; over: boolean}

export function insertBefore<T>(items: T[], before: string | null, item: T, id: (value: T) => string): T[] {
  const next = items.filter(value => id(value) !== id(item))
  const index = next.findIndex(value => id(value) === before)
  next.splice(index < 0 ? next.length : index, 0, item)
  return next
}

function sameSlot(a: SortSlot, b: SortSlot) {
  return a.group === b.group && a.before === b.before
}

function items(group: HTMLElement) {
  return Array.from(group.children).filter((node): node is HTMLElement =>
    node instanceof HTMLElement && node.dataset.sortItem !== undefined)
}

export function animateSort(node: HTMLElement, x: number, y: number) {
  return node.animate([{transform:`translate(${x}px,${y}px)`}, {transform:'none'}],
    {duration:165, easing:'cubic-bezier(.2,.75,.25,1)'})
}

export function useSortable<T extends HTMLElement>(commit: (id: string, kind: string, target: SortSlot) => void) {
  const root = useRef<T>(null)
  const stop = useRef<(() => void) | null>(null)
  const callback = useRef(commit)
  const positions = useRef<Map<string, DOMRect> | null>(null)
  const settlingItem = useRef<string | null>(null)
  const animations = useRef(new Map<HTMLElement, Animation>())
  const skipClick = useRef(false)
  const [drag, setDrag] = useState<Drag | null>(null)

  function remember() {
    positions.current = new Map(Array.from(root.current!.querySelectorAll<HTMLElement>('[data-sort-item]'),
      node => [node.dataset.sortItem!, node.getBoundingClientRect()]))
  }

  useLayoutEffect(() => {
    callback.current = commit
    const previous = positions.current
    const settling = settlingItem.current
    positions.current = null
    settlingItem.current = null
    if (!previous || !root.current || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const shifts = Array.from(root.current.querySelectorAll<HTMLElement>('[data-sort-item]'), node => {
      animations.current.get(node)?.cancel()
      return node
    }).map(node => {
      const from = previous.get(node.dataset.sortItem!)
      const to = node.getBoundingClientRect()
      // Nested rows travel with their outer item. Only animate their local displacement.
      const parent = node.parentElement?.closest<HTMLElement>('[data-sort-item]')
      if (settling && parent?.closest('[data-sort-item="'+CSS.escape(settling)+'"]')) return {node,x:0,y:0}
      const parentFrom = parent && previous.get(parent.dataset.sortItem!)
      const parentTo = parentFrom && parent.getBoundingClientRect()
      const x = from ? from.left - to.left - (parentFrom && parentTo ? parentFrom.left - parentTo.left : 0) : 0
      const y = from ? from.top - to.top - (parentFrom && parentTo ? parentFrom.top - parentTo.top : 0) : 0
      return {node, x, y}
    })
    animations.current.clear()
    for (const {node, x, y} of shifts) {
      if (node.closest('[data-sort-placeholder]') || (Math.abs(x) < 1 && Math.abs(y) < 1)) continue
      const animation = animateSort(node,x,y)
      animations.current.set(node, animation)
      animation.onfinish = () => {
        if (animations.current.get(node) === animation) animations.current.delete(node)
      }
    }
  })

  useLayoutEffect(() => () => {
    stop.current?.()
    for (const animation of animations.current.values()) animation.cancel()
  }, [])

  function resetClick() { skipClick.current = false }

  function begin(event: ReactPointerEvent<HTMLElement>) {
    if (event.button !== 0 || !event.isPrimary || stop.current || !root.current) return
    const container = root.current
    const node = event.currentTarget.closest<HTMLElement>('[data-sort-item]')
    const group = node?.parentElement
    if (!node || !group?.dataset.sortKind || group.dataset.sortGroup === undefined) return
    const sourceNode = node
    const kind = group.dataset.sortKind
    const horizontal = group.dataset.sortAxis === 'x'
    const siblings = items(group)
    const source = {group:group.dataset.sortGroup, before:siblings[siblings.indexOf(node) + 1]?.dataset.sortItem ?? null}
    const id = node.dataset.sortItem!
    const bounds = node.getBoundingClientRect()
    const {clientX: startX, clientY: startY, pointerId} = event
    let x = startX, y = startY
    let overlay: HTMLElement | null = null
    let frame = 0
    let target = source
    let over = true

    function preview(pointX: number, pointY: number) {
      if (!overlay) return
      overlay.style.transform = `translate3d(${bounds.left + pointX - startX}px,${bounds.top + pointY - startY}px,0)`
      let hit = document.elementFromPoint(pointX, pointY)
      let targetGroup: HTMLElement | null = null
      while (hit && container.contains(hit)) {
        if (hit instanceof HTMLElement && hit.dataset.sortKind === kind) {
          if (kind !== 'sidebar-page' || hit.dataset.sortGroup === source.group) targetGroup = hit
          break
        }
        hit = hit.parentElement
      }
      if (!targetGroup) {
        if (over) { over = false; setDrag({id,kind,source,target,over}) }
        return
      }
      const coordinate = horizontal ? pointX : pointY
      let before: string | null = null
      for (const candidate of items(targetGroup)) {
        const rect = candidate.getBoundingClientRect()
        const start = horizontal ? rect.left : rect.top
        const end = horizontal ? rect.right : rect.bottom
        if (candidate.dataset.sortItem === id) {
          if (target.group === targetGroup.dataset.sortGroup && coordinate >= start && coordinate <= end) {
            if (!over) { over = true; setDrag({id,kind,source,target,over}) }
            return
          }
          continue
        }
        if (coordinate < (start + end) / 2) { before = candidate.dataset.sortItem!; break }
      }
      const next = {group:targetGroup.dataset.sortGroup!, before}
      if (!over || !sameSlot(next, target)) {
        remember()
        target = next
        over = true
        setDrag({id,kind,source,target,over})
      }
    }

    function scroll() {
      const rect = container.getBoundingClientRect()
      const step = (value: number, start: number, end: number) =>
        value < start + 32 ? -Math.ceil((start + 32 - value) / 4)
          : value > end - 32 ? Math.ceil((value - end + 32) / 4) : 0
      if (x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom) {
        const {scrollLeft, scrollTop} = container
        if (container.scrollWidth > container.clientWidth) container.scrollLeft += step(x, rect.left, rect.right)
        if (container.scrollHeight > container.clientHeight) container.scrollTop += step(y, rect.top, rect.bottom)
        if (container.scrollLeft !== scrollLeft || container.scrollTop !== scrollTop) preview(x,y)
      }
      frame = requestAnimationFrame(scroll)
    }

    function move(e: PointerEvent) {
      if (e.pointerId !== pointerId) return
      x = e.clientX
      y = e.clientY
      if (!overlay) {
        if (Math.hypot(x - startX, y - startY) < 5) return
        overlay = sourceNode.cloneNode(true) as HTMLElement
        overlay.removeAttribute('data-sort-item')
        overlay.querySelectorAll('[data-sort-item],[data-sort-kind],[id]').forEach(child => {
          child.removeAttribute('data-sort-item')
          child.removeAttribute('data-sort-kind')
          child.removeAttribute('id')
        })
        overlay.classList.add('sort-overlay')
        overlay.style.width = bounds.width + 'px'
        overlay.style.height = bounds.height + 'px'
        overlay.setAttribute('aria-hidden', 'true')
        overlay.inert = true
        container.append(overlay)
        container.classList.add('sorting')
        container.addEventListener('lostpointercapture', cancel)
        container.setPointerCapture(pointerId)
        setDrag({id,kind,source,target,over})
        frame = requestAnimationFrame(scroll)
      }
      e.preventDefault()
      preview(x,y)
    }

    function finish() {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', release)
      window.removeEventListener('pointercancel', cancel)
      window.removeEventListener('blur', finish)
      window.removeEventListener('keydown', key)
      container.removeEventListener('lostpointercapture', cancel)
      if (container.hasPointerCapture(pointerId)) container.releasePointerCapture(pointerId)
      stop.current = null
      cancelAnimationFrame(frame)
      if (overlay) {
        if (container.isConnected && root.current) {
          remember()
          positions.current?.set(id, overlay.getBoundingClientRect())
          settlingItem.current = id
        }
        overlay.remove()
        overlay = null
        container.classList.remove('sorting')
        skipClick.current = true
        setDrag(null)
      }
    }

    function release(e: PointerEvent) {
      if (e.pointerId !== pointerId) return
      if (overlay && (x !== e.clientX || y !== e.clientY)) preview(e.clientX, e.clientY)
      const drop = overlay && over && !sameSlot(source, target)
      finish()
      if (drop) callback.current(id, kind, target)
    }
    function cancel(e: PointerEvent) { if (e.pointerId === pointerId) finish() }
    function key(e: KeyboardEvent) { if (e.key === 'Escape') finish() }

    stop.current = finish
    window.addEventListener('pointermove', move, {passive:false})
    window.addEventListener('pointerup', release)
    window.addEventListener('pointercancel', cancel)
    window.addEventListener('blur', finish)
    window.addEventListener('keydown', key)
  }

  function suppressClick(event: MouseEvent) {
    if (skipClick.current && event.detail) {
      event.preventDefault()
      event.stopPropagation()
      skipClick.current = false
    }
  }

  return {root, drag, begin, resetClick, suppressClick}
}
