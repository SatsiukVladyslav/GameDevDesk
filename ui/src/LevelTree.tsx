import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { FileText, Layers3, LayoutGrid, Plus, Table2, Columns3, CalendarDays, Ellipsis, Pencil, Trash2 } from 'lucide-react'
import { materialNames, type Content, type Material } from './material'
import type { Level, Project } from './model'
import { insertBefore, useSortable } from './useSortable'

const icons = { document:FileText, table:Table2, tasks:Columns3, timeline:CalendarDays }
const kinds = Object.keys(icons) as Content['kind'][]

type Props = {
  project: Project; levelId: string; materialId: string | null; expanded: Set<string>
  choose(id: string, material?: string): void
  renameLevel(level: Level): void
  removeLevel(level: Level): void
  renameMaterial(material: Material): void
  removeMaterial(material:Material):void
  orderLevels(order: string[]): void
  orderPages(levelId: string, order: string[]): void
  toggleBoard(id:string,visible:boolean):void
  collapse(id: string): void
  addPage(id:string,kind:Content['kind']):void
}

function pageIds(project: Project, level: Level) {
  return [
    {id:'board/'+level.id, position:level.boardPosition},
    ...project.materials.filter(material => material.levelId === level.id)
  ].sort((a,b) => a.position-b.position).map(page => page.id)
}
const identity = (id: string) => id

export function LevelTree({ project, levelId, materialId, expanded, choose, collapse, addPage,
  renameLevel, removeLevel, renameMaterial, removeMaterial, orderLevels, orderPages, toggleBoard }: Props) {
  const [menu, showMenu] = useState<string | null>(null)
  const activeMenu = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    activeMenu.current?.querySelector('.page-menu,.create-material')?.scrollIntoView({block:'nearest'})
  }, [menu])
  const {root, drag, begin, resetClick, suppressClick} = useSortable((id, kind, target) => {
    showMenu(null)
    if (kind === 'sidebar-level') orderLevels(insertBefore(project.levels.map(level => level.id), target.before, id, identity))
    else {
      const level = project.levels.find(level => level.id === target.group)!
      const order = insertBefore(pageIds(project,level), target.before, id, identity)
      orderPages(level.id, order.map(id => id === 'board/'+level.id ? 'board' : id))
    }
  })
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

  function actions(key:string,name:string,remove:()=>void,rename?:()=>void,canRemove=true){
    return <div className="page-actions" ref={menu===key?activeMenu:undefined}>
      <button title={'Дії: '+name} aria-label={'Дії: '+name} aria-expanded={menu===key} onClick={()=>showMenu(menu===key?null:key)}><Ellipsis/></button>
      {menu===key&&!drag&&<div className="page-menu">
        {rename&&<button onClick={()=>{showMenu(null);rename()}}><Pencil/>Перейменувати</button>}
        <button disabled={!canRemove} title={canRemove?undefined:'У проєкті має залишатися хоча б один рівень'}
          onClick={()=>{showMenu(null);remove()}}><Trash2/>Видалити</button>
      </div>}
    </div>
  }
  const order = project.levels.map(level => level.id)
  const levels = drag?.kind === 'sidebar-level' ? insertBefore(order,drag.target.before,drag.id,identity) : order
  return <nav ref={root} aria-label="Рівні та матеріали" data-sort-group="levels" data-sort-kind="sidebar-level"
    onPointerDownCapture={resetClick} onClickCapture={suppressClick}>{levels.map(id => {
    const level = project.levels.find(level => level.id === id)!
    const opened = expanded.has(level.id)
    const current = level.id === levelId
    const boardId = 'board/'+level.id
    const visible = pageIds(project,level).filter(id => id !== boardId || !level.board.hidden)
    const pages = drag?.kind === 'sidebar-page' && drag.source.group === level.id
      ? insertBefore(visible,drag.target.before,drag.id,identity) : visible
    return <div key={level.id} data-sort-item={level.id} data-sort-placeholder={drag?.id===level.id ? '' : undefined}>
      <div className="page-entry">
        <button className={current ? 'level-open sort-handle' : 'sort-handle'} onPointerDown={begin}
          aria-expanded={opened} onClick={() => {
        showMenu(null)
        if (opened && current) collapse(level.id)
        else choose(level.id)
        }}><Layers3/><span>{level.name}</span></button>
        {actions('level/'+level.id,level.name,()=>removeLevel(level),()=>renameLevel(level),project.levels.length>1)}
      </div>
      {opened && <div className="material-tree" data-sort-group={level.id} data-sort-kind="sidebar-page">
        {pages.map(id => {
          const material = project.materials.find(item => item.id === id)
          const Icon = material ? icons[material.content.kind] : LayoutGrid
          const name = material?.name ?? 'Дошка'
          const selected = current && (material?.id ?? null) === materialId
          return <div key={id} className="page-entry" data-sort-item={id} data-sort-placeholder={drag?.id===id ? '' : undefined}>
            <button className={selected ? 'current sort-handle' : 'sort-handle'} onPointerDown={begin}
              onClick={() => { showMenu(null); choose(level.id,material?.id) }}><Icon/><span>{name}</span></button>
            {actions(id,name,material?()=>removeMaterial(material):()=>toggleBoard(level.id,false),
              material?()=>renameMaterial(material):undefined)}
          </div>
        })}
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
