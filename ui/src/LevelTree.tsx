import { useEffect, useRef, useState } from 'react'
import { FileText, Layers3, LayoutGrid, Plus, Table2, Columns3, CalendarDays, Ellipsis, Trash2 } from 'lucide-react'
import { materialNames, type Content, type Material } from './material'
import type { Project } from './model'

const icons = { document:FileText, table:Table2, tasks:Columns3, timeline:CalendarDays }
const kinds = Object.keys(icons) as Content['kind'][]

type Props = {
  project: Project; levelId: string; materialId: string | null; expanded: Set<string>
  choose(id: string, material?: string): void
  removeMaterial(material:Material):void
  toggleBoard(id:string,visible:boolean):void
  collapse(id: string): void
  addPage(id:string,kind:Content['kind']):void
}

export function LevelTree({ project, levelId, materialId, expanded, choose, collapse, addPage, removeMaterial, toggleBoard }: Props) {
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

  function pageActions(key:string,name:string,remove:()=>void){
    return <div className="page-actions" ref={menu===key?activeMenu:undefined}>
      <button title={'Дії: '+name} aria-expanded={menu===key} onClick={()=>showMenu(menu===key?null:key)}><Ellipsis/></button>
      {menu===key&&<div className="page-menu"><button onClick={()=>{showMenu(null);remove()}}><Trash2/>Видалити</button></div>}
    </div>
  }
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
        {!level.board.hidden&&<div className="page-entry"><button className={current && !materialId ? 'current' : ''} onClick={() => choose(level.id)}><LayoutGrid/>Дошка</button>{pageActions("board/"+level.id,"Дошка",()=>toggleBoard(level.id,false))}</div>}
        {project.materials.filter(m => m.levelId === level.id).map(m => {const Icon=icons[m.content.kind];return <div className="page-entry" key={m.id}><button
          className={m.id === materialId ? 'current' : ''} onClick={() => choose(level.id, m.id)}>
          <Icon/><span>{m.name}</span></button>{pageActions(m.id,m.name,()=>removeMaterial(m))}</div>})}
        <div ref={menu === level.id ? activeMenu : undefined}>
          <button aria-expanded={menu === level.id} onClick={() => showMenu(menu === level.id ? null : level.id)}><Plus/>Додати</button>
          {menu === level.id && <div className="create-material">
            {level.board.hidden&&<button onClick={()=>{showMenu(null);toggleBoard(level.id,true)}}><LayoutGrid/>Дошка</button>}
            {kinds.map(kind => {const Icon=icons[kind];return <button key={kind} onClick={()=>{showMenu(null);addPage(level.id,kind)}}><Icon/>{materialNames[kind]}</button>})}
          </div>}
        </div>
      </div>}
    </div>
  })}</nav>
}
