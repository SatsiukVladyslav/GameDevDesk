import { useEffect, useRef, useState } from 'react'
import { FileText, Layers3, LayoutGrid, Plus, Table2, Columns3, CalendarDays } from 'lucide-react'
import { materialNames, type Content } from './material'
import type { Project } from './model'

const icons = { document:FileText, table:Table2, tasks:Columns3, timeline:CalendarDays }
const kinds = Object.keys(icons) as Content['kind'][]

type Props = {
  project: Project; levelId: string; materialId: string | null; expanded: Set<string>
  choose(id: string, material?: string): void
  collapse(id: string): void
  addPage(id:string,kind:Content['kind']):void
}

export function LevelTree({ project, levelId, materialId, expanded, choose, collapse, addPage }: Props) {
  const [menu, showMenu] = useState<string | null>(null)
  const activeMenu = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!menu) return
    function outside(event: MouseEvent) {
      if (event.target instanceof Node && !activeMenu.current?.contains(event.target)) showMenu(null)
    }
    function escape(event: KeyboardEvent) {
      if (event.key !== 'Escape') return
      activeMenu.current?.querySelector('button')?.focus()
      showMenu(null)
    }
    document.addEventListener('click', outside, true)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('click', outside, true)
      document.removeEventListener('keydown', escape)
    }
  }, [menu])

  return <nav aria-label="Рівні та матеріали">{project.levels.map(level => {
    const opened = expanded.has(level.id)
    const current = level.id === levelId
    return <div key={level.id}>
      <button className={current ? 'level-open' : ''} aria-expanded={opened} onClick={() => {
        showMenu(null)
        if (opened && current) collapse(level.id)
        else choose(level.id)
      }}><Layers3/>{level.name}</button>
      {opened && <div className="material-tree">
        <button className={current && !materialId ? 'current' : ''} onClick={() => choose(level.id)}><LayoutGrid/>Дошка</button>
        {project.materials.filter(m => m.levelId === level.id).map(m => {const Icon=icons[m.content.kind];return <button key={m.id}
          className={m.id === materialId ? 'current' : ''} onClick={() => choose(level.id, m.id)}>
          <Icon/><span>{m.name}</span></button>})}
        <div ref={menu === level.id ? activeMenu : undefined}>
          <button aria-expanded={menu === level.id} onClick={() => showMenu(menu === level.id ? null : level.id)}><Plus/>Додати</button>
          {menu === level.id && <div className="create-material">
            {kinds.map(kind => {const Icon=icons[kind];return <button key={kind} onClick={()=>{showMenu(null);addPage(level.id,kind)}}><Icon/>{materialNames[kind]}</button>})}
          </div>}
        </div>
      </div>}
    </div>
  })}</nav>
}
