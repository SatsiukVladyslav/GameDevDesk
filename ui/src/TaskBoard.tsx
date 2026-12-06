import { useEffect, useState } from 'react'
import { Plus, CalendarDays, Trash2, Ellipsis } from 'lucide-react'
import { TaskWindow } from './TaskWindow'
import type { Category, Task, TasksContent } from './material'
import { insertBefore, useSortable, type SortSlot } from './useSortable'

export function localDay(date = new Date()) {
  return [date.getFullYear(), String(date.getMonth()+1).padStart(2,'0'), String(date.getDate()).padStart(2,'0')].join('-')
}
const formatDue = new Intl.DateTimeFormat('uk-UA', {day:'numeric',month:'short',year:'numeric',timeZone:'UTC'})

type CardDraft = { column:string; card:Task }
const idOf = (item: {id: string}) => item.id

function reorder(columns:Category[], id:string, kind:string, target:SortSlot) {
  if (kind === 'category') {
    const column = columns.find(c => c.id === id)
    return column ? insertBefore(columns,target.before,column,idOf) : columns
  }
  const card = columns.flatMap(column => column.cards).find(card => card.id === id)
  if (!card) return columns
  return columns.map(column => {
    const cards = column.id === target.group
      ? insertBefore(column.cards,target.before,card,idOf) : column.cards.filter(card => card.id !== id)
    return {...column,cards}
  })
}

export function TaskBoard({content, change}:{content:TasksContent; change(value:TasksContent):void}) {
  const [draft,setDraft] = useState<CardDraft|null>(null)
  const [category,setCategory] = useState<string|null>(null)
  const columns = content.categories
  const save = (categories:Category[]) => change({kind:'tasks',categories})

  const [selected,select]=useState<string|null>(null)
  const [options,setOptions]=useState<string|null>(null)
  const [opened,setOpened]=useState<string|null>(null)
  const openedTask=columns.flatMap(c=>c.cards).find(t=>t.id===opened)
  const [menu,setMenu]=useState<{id:string;x:number;y:number}|null>(null)
  const {root, drag, begin, resetClick, suppressClick} = useSortable<HTMLDivElement>((id,kind,target) => {
    setOptions(null);setDraft(null);setMenu(null)
    save(reorder(columns,id,kind,target))
  })
  const preview = drag ? reorder(columns,drag.id,drag.kind,drag.target) : columns
  useEffect(()=>{
    function outside(e:MouseEvent){
      if(!(e.target instanceof Element))return
      if(!e.target.closest('.card-form'))setDraft(null)
      if(!e.target.closest('.category-tools'))setOptions(null)
      if(!e.target.closest('.task-menu'))setMenu(null)
      if(!e.target.closest('[data-card],.task-menu,.card-form,.task-window'))select(null)
    }
    function escape(e:KeyboardEvent){if(e.key==='Escape'&&!(e.target as Element)?.closest('.task-window')){setMenu(null);setOptions(null);setDraft(null);select(null)}}
    document.addEventListener('click',outside,true)
    document.addEventListener('keydown',escape)
    return ()=>{document.removeEventListener('click',outside,true);document.removeEventListener('keydown',escape)}
  },[])
  function removeCard(id:string){
    save(columns.map(c=>({...c,cards:c.cards.filter(t=>t.id!==id)})))
    setMenu(null);setDraft(null);select(null)
  }
  function patchColumn(id:string,fields:Partial<Pick<Category,'color'|'name'>>){
    save(columns.map(c=>c.id===id?{...c,...fields}:c))
  }
  function editor() {
    if(!draft)return null
    const {card,column}=draft
    function update(fields:Partial<Task>) {setDraft({column,card:{...card,...fields}})}
    return <form className="card-form" onKeyDown={e=>{if(e.key==='Escape')setDraft(null)}} onSubmit={e=>{
      e.preventDefault()
      if(!card.title.trim() || !card.due)return
      const next={...card,title:card.title.trim()}
      save(columns.map(c=>c.id!==column?c:{...c,cards:[...c.cards,next]}))
      setDraft(null)
    }}>
      <input required autoFocus aria-label="Назва таски" placeholder="Назва таски" value={card.title} onChange={e=>update({title:e.target.value})}/>
      <label>Дедлайн<input required type="date" max="9999-12-31" value={card.due} onChange={e=>update({due:e.target.value})}/></label>
      <div><button type="submit">Зберегти</button><button type="button" onClick={()=>setDraft(null)}>Скасувати</button></div>
    </form>
  }
  return <div ref={root} className="kanban" data-sort-group="categories" data-sort-kind="category" data-sort-axis="x"
    onPointerDownCapture={resetClick} onClickCapture={suppressClick}>
    {preview.map(c=><section key={c.id} className="kanban-column" data-sort-item={c.id}
      data-sort-placeholder={drag?.id===c.id ? '' : undefined} style={{borderTopColor:c.color}}>
    <div className="category-head"><h3 className="sort-handle" title="Перетягнути категорію" onPointerDown={begin}>{c.name}</h3>
    <div className="category-tools"><button title="Налаштування категорії" aria-expanded={options===c.id} onClick={()=>setOptions(options===c.id?null:c.id)}><Ellipsis size={16}/></button>
    {options===c.id&&!drag&&<div className="category-menu">
      <label>Назва<input defaultValue={c.name} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur()}}
        onBlur={e=>{const name=e.target.value.trim();if(name&&name!==c.name)patchColumn(c.id,{name});else e.target.value=c.name}}/></label>
      <label>Колір<input type="color" value={c.color??'#535353'} onChange={e=>patchColumn(c.id,{color:e.target.value})}/></label>
      <button onClick={()=>{
        if(c.cards.length&&!window.confirm('Видалити категорію «'+c.name+'» разом із тасками ('+c.cards.length+')?'))return
        save(columns.filter(col=>col.id!==c.id));setOptions(null)
      }}><Trash2 size={14}/>Видалити категорію</button>
    </div>}</div></div>
    <div className="task-list" data-sort-group={c.id} data-sort-kind="card">
    {c.cards.map(card=><button key={card.id} type="button" className={'task-card sort-handle'+(selected===card.id?' selected':'')}
        data-card={card.id} data-sort-item={card.id} data-sort-placeholder={drag?.id===card.id ? '' : undefined}
        style={{borderLeftColor:c.color}} onPointerDown={begin} onClick={()=>{select(card.id);setOpened(card.id)}}
        onKeyDown={e=>{
          if(e.key==='Delete'&&selected===card.id){e.preventDefault();removeCard(card.id)}
          
        }}
        onContextMenu={e=>{e.preventDefault();setOptions(null);setDraft(null);e.currentTarget.focus();select(card.id);setMenu({id:card.id,x:Math.min(e.clientX,window.innerWidth-180),y:Math.min(e.clientY,window.innerHeight-100)})}}>
        <strong>{card.title}</strong><small><CalendarDays size={13}/>{formatDue.format(new Date(card.due))}</small>
      </button>)}
    {draft?.column===c.id ? editor():<button className="add-task" aria-label={'Додати таску в '+c.name} onClick={()=>{
      setDraft({column:c.id,card:{id:crypto.randomUUID(),title:'',due:localDay()}})
    }}><Plus size={16}/>Таска</button>}
    </div>
  </section>)}
  {category===null?<button onClick={()=>setCategory('')}><Plus size={16}/>Категорія</button>:
    <form onSubmit={e=>{e.preventDefault();if(category.trim()){save([...columns,{id:crypto.randomUUID(),name:category.trim(),cards:[]}]);setCategory(null)}}}>
      <input required autoFocus aria-label="Назва категорії" placeholder="Назва категорії" value={category}
        onChange={e=>setCategory(e.target.value)} onKeyDown={e=>{if(e.key==='Escape')setCategory(null)}}/>
      <button type="submit" aria-label="Зберегти категорію"><Plus size={16}/></button>
    </form>}
    {opened&&openedTask&&<TaskWindow key={opened} task={openedTask} close={()=>setOpened(null)} update={fields=>save(columns.map(c=>({...c,cards:c.cards.map(t=>t.id===opened?{...t,...fields}:t)})))}/>}
    {menu&&<div className="task-menu" style={{left:menu.x,top:menu.y}}><button onClick={()=>removeCard(menu.id)}><Trash2 size={14}/>Видалити таску</button></div>}
  </div>
}
