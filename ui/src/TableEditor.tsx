import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { GripHorizontal, GripVertical, Minus, Plus } from 'lucide-react'
import { emptyRow, type TableContent } from './material'

import { moved, useBandDrag, type Band } from './useBandDrag'
import { animateSort } from './useSortable'

type Props = { content: TableContent; change(next: TableContent): void; linkedRowId: string | null }
type Axis = Band['axis']

export function TableEditor({ content, change, linkedRowId }: Props) {
  const grid = useRef<HTMLTableElement>(null)
  const pendingFocus = useRef<{ row: number; column: number } | null>(null)
  const settling = useRef<DOMRect[][] | null>(null)
  const [selection, select] = useState<Band | null>(null)
  const [preview, hover] = useState<Band | null>(null)
  const { rows, columnCount } = content

  const { drag, begin } = useBandDrag(grid, (band, target) => {
    if (grid.current?.querySelector('.band-lifted') && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const before = Array.from(grid.current.rows, row => Array.from(row.cells, cell => cell.getBoundingClientRect()))
      settling.current = band.axis === 'row' ? moved(before,band.index,target)
        : before.map(row => moved(row,band.index,target))
    }
    if (target !== band.index) {
      const nextRows = band.axis === 'row' ? moved(rows,band.index,target) :
        rows.map(row => ({ ...row, cells:moved(row.cells,band.index,target) }))
      change({ ...content, rows:nextRows })
    }
    select({ axis:band.axis, index:target })
    hover(null)
  })

  useLayoutEffect(() => {
    const before = settling.current
    if (!before || !grid.current) return
    settling.current = null
    Array.from(grid.current.rows).forEach((row, i) => Array.from(row.cells).forEach((cell, j) => {
      const from = before[i][j]
      const to = cell.getBoundingClientRect()
      const x = from.left - to.left, y = from.top - to.top
      if (Math.abs(x) >= 1 || Math.abs(y) >= 1) animateSort(cell,x,y)
    }))
  })

  function cellMotion(row: number, column: number) {
    if (!drag) return
    const index = drag.axis === 'row' ? row : column
    let offset = 0
    if (index === drag.index) offset = drag.offset
    else if (index > drag.index && index <= drag.target) offset = -drag.size
    else if (index < drag.index && index >= drag.target) offset = drag.size
    const transform = drag.axis === 'row' ? 'translateY' : 'translateX'
    return { transform:transform+'('+offset+'px)', zIndex:index === drag.index ? 4 : 1 }
  }

  useLayoutEffect(() => {
    if (linkedRowId) grid.current?.rows.namedItem(linkedRowId)?.querySelector('textarea')?.focus()
  }, [linkedRowId])

  useLayoutEffect(() => {
    const target = pendingFocus.current
    if (target) grid.current?.rows[target.row]?.cells[target.column]?.querySelector('textarea')?.focus()
    pendingFocus.current = null
  }, [content])

  useEffect(() => {
    if (!selection) return
    function outside(event: PointerEvent) {
      const control = event.target instanceof Element && event.target.closest('.axis-control')
      if (!control || !grid.current?.contains(control)) { select(null); hover(null) }
    }
    function escape(event: KeyboardEvent) {
      if (event.key === 'Escape') { select(null); hover(null) }
    }
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside, true)
      document.removeEventListener('keydown', escape)
    }
  }, [selection])

  function addColumn() {
    select(null); hover(null)
    pendingFocus.current = { row: 0, column: columnCount }
    change({ ...content, columnCount: columnCount + 1, rows: rows.map(r => ({ ...r, cells: [...r.cells, ''] })) })
  }
  function addRow() {
    select(null); hover(null)
    pendingFocus.current = { row: rows.length, column: 0 }
    change({ ...content, rows: [...rows, emptyRow(columnCount)] })
  }
  function remove({ axis, index }: Band) {
    select(null); hover(null)
    if (axis === 'row') {
      const remaining = rows.filter((_, i) => i !== index)
      if (!remaining.length) remaining.push(emptyRow(columnCount))
      pendingFocus.current = { row: Math.min(index, remaining.length - 1), column: 0 }
      change({ ...content, rows: remaining })
    } else {
      const width = Math.max(1, columnCount - 1)
      pendingFocus.current = { row: 0, column: Math.min(index, width - 1) }
      change({ ...content, columnCount: width, rows: rows.map(row => ({
        ...row, cells: columnCount === 1 ? [''] : row.cells.filter((_, i) => i !== index)
      })) })
    }
  }
  function editCell(rowIndex: number, column: number, value: string) {
    const nextRows = rows.slice()
    const row = rows[rowIndex]
    const cells = row.cells.slice()
    cells[column] = value
    nextRows[rowIndex] = { ...row, cells }
    change({ ...content, rows: nextRows })
  }
  function handle(axis: Axis, index: number) {
    const band = { axis, index }
    const active = selection?.axis === axis && selection.index === index
    const label = (axis === 'row' ? 'рядок ' : 'стовпець ') + (index + 1)
    return <div className={'axis-control axis-' + axis} onPointerEnter={() => hover(band)} onPointerLeave={() => hover(null)}>
      <button type="button" className="axis-pick" aria-label={'Виділити ' + label}
        aria-pressed={active} title={'Виділити або перетягнути ' + label} onFocus={() => hover(band)}
        onPointerDown={event => begin(event,band)} onBlur={() => hover(null)}
        onClick={event => { if (event.detail === 0) select(band) }}>
        {axis === 'row' ? <GripVertical/> : <GripHorizontal/>}
      </button>
      {active && <button type="button" className="axis-minus" title={'Видалити ' + label}
        aria-label={'Видалити ' + label} onClick={() => remove(band)}><Minus size={14}/></button>}
    </div>
  }
  function matches(band: Band | null, row: number, column: number) {
    return band && band.index === (band.axis === 'row' ? row : column)
  }

  return <div className="material-view"><div className="grid-scroll"><div className={'grid-frame' + (drag ? ' grid-dragging' : '')}>
    <table className="simple-grid" aria-label="Таблиця рівня" ref={grid}><tbody>
      {rows.map((row, index) => <tr key={row.id} id={row.id}>
        {row.cells.map((text, column) => <td key={column}
          style={cellMotion(index,column)}
          className={matches(drag,index,column) ? 'band-lifted' : matches(selection,index,column) ? 'band-selected' : matches(preview,index,column) ? 'band-preview' : undefined}>
          {index === 0 && handle('column',column)}
          {column === 0 && handle('row',index)}
          <textarea rows={1} spellCheck={false} aria-label={`Рядок ${index + 1}, стовпець ${column + 1}`}
            onFocus={() => { select(null); hover(null) }}
            value={text} onChange={e => editCell(index, column, e.target.value)}/>
        </td>)}
      </tr>)}
    </tbody></table>
    {drag && <div aria-hidden="true" className={'drop-line line-'+drag.axis}
      style={drag.axis === 'row' ? {top:drag.marker} : {left:drag.marker}}/>}
    <button className="grid-plus add-column" aria-label="Додати стовпець" title="Додати стовпець" onClick={addColumn}><Plus/></button>
    <button className="grid-plus add-row" aria-label="Додати рядок" title="Додати рядок" onClick={addRow}><Plus/></button>
  </div></div></div>
}
