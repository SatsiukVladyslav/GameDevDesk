import { useEffect, useState, type DragEvent } from 'react'
import { Plus, Clock3, Trash2, Ellipsis } from 'lucide-react'
import { TaskWindow } from './TaskWindow'
import type { Category, Task, TasksContent } from './material'

export function localDay(date = new Date()) {
  return [date.getFullYear(), String(date.getMonth()+1).padStart(2,'0'), String(date.getDate()).padStart(2,'0')].join('-')
}
const formatDue = new Intl.DateTimeFormat('uk-UA', {day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'})

type Slot = { column:string; before:string|null }
type CardDraft = { column:string; card:Task }

export function TaskBoard({content, change}:{content:TasksContent; change(value:TasksContent):void}) {
  const [draft,setDraft] = useState<CardDraft|null>(null)
  const [category,setCategory] = useState<string|null>(null)
  const [drag,setDrag] = useState<string|null>(null)
  const [slot,setSlot] = useState<Slot|null>(null)
  const columns = content.categories
  const save = (categories:Category[]) => change({kind:'tasks',categories})

  const [columnDrag,setColumnDrag]=useState<string|null>(null)
  const [edge,setEdge]=useState<{id:string;after:boolean}|null>(null)
  const [selected,select]=useState<string|null>(null)
  const [options,setOptions]=useState<string|null>(null)
  const [opened,setOpened]=useState<string|null>(null)
  const openedTask=columns.flatMap(c=>c.cards).find(t=>t.id===opened)
  const [menu,setMenu]=useState<{id:string;x:number;y:number}|null>(null)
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
  function moveColumn(id:string,after:boolean){
    const source=columns.find(c=>c.id===columnDrag)
    if(source&&source.id!==id){
      const next=columns.filter(c=>c.id!==source.id)
      next.splice(next.findIndex(c=>c.id===id)+Number(after),0,source)
      save(next)
    }
    setColumnDrag(null);setEdge(null)
  }

  function place(event:DragEvent<HTMLElement>, column:string):Slot {
    const nodes=event.currentTarget.querySelectorAll<HTMLElement>('[data-card]')
    for(const node of nodes) {
      if(node.dataset.card===drag) continue
      const rect=node.getBoundingClientRect()
      if(event.clientY < rect.top + rect.height/2) return {column,before:node.dataset.card!}
    }
    return {column,before:null}
  }
  function drop(target:Slot) {
    const card=columns.flatMap(c=>c.cards).find(t=>t.id===drag)
    if(card)save(columns.map(c=>{
      const cards=c.cards.filter(t=>t.id!==drag)
      if(c.id===target.column) {
        const index=cards.findIndex(t=>t.id===target.before)
        cards.splice(index<0 ? cards.length : index,0,card)
      }
      return {...c,cards}
    }))
    setDrag(null);setSlot(null)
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
      <label>Дедлайн<input required type="datetime-local" value={card.due} onChange={e=>update({due:e.target.value})}/></label>
      <div><button type="submit">Зберегти</button><button type="button" onClick={()=>setDraft(null)}>Скасувати</button></div>
    </form>
  }
  return <div className="kanban">{columns.map(c=><section key={c.id} className={'kanban-column'+(edge?.id===c.id?(edge.after?' drop-after':' drop-before'):'')}
    style={{borderTopColor:c.color}}
    onDragOver={e=>{
      if(columnDrag){e.preventDefault();const box=e.currentTarget.getBoundingClientRect();setEdge({id:c.id,after:e.clientX>box.left+box.width/2});return}
      if(drag){e.preventDefault();e.dataTransfer.dropEffect='move';setSlot(place(e,c.id))}}}
    onDrop={e=>{
      if(columnDrag){e.preventDefault();const box=e.currentTarget.getBoundingClientRect();moveColumn(c.id,e.clientX>box.left+box.width/2);return}
      if(drag){e.preventDefault();drop(place(e,c.id))}}}>
    <div className="category-head"><h3 draggable title="Перетягнути категорію" onDragStart={e=>{
      e.dataTransfer.setData('text/plain',c.id);e.dataTransfer.effectAllowed='move'
      e.dataTransfer.setDragImage(e.currentTarget.closest('section')!,16,16)
      setColumnDrag(c.id);setOptions(null)
    }} onDragEnd={()=>{setColumnDrag(null);setEdge(null)}}>{c.name}</h3>
    <div className="category-tools"><button title="Налаштування категорії" aria-expanded={options===c.id} onClick={()=>setOptions(options===c.id?null:c.id)}><Ellipsis size={16}/></button>
    {options===c.id&&<div className="category-menu">
      <label>Назва<input defaultValue={c.name} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur()}}
        onBlur={e=>{const name=e.target.value.trim();if(name&&name!==c.name)patchColumn(c.id,{name});else e.target.value=c.name}}/></label>
      <label>Колір<input type="color" value={c.color??'#535353'} onChange={e=>patchColumn(c.id,{color:e.target.value})}/></label>
      <button onClick={()=>{
        if(c.cards.length&&!window.confirm('Видалити категорію «'+c.name+'» разом із тасками ('+c.cards.length+')?'))return
        save(columns.filter(col=>col.id!==c.id));setOptions(null)
      }}><Trash2 size={14}/>Видалити категорію</button>
    </div>}</div></div>
    {c.cards.map(card=><div key={card.id}>
      {drag&&slot?.column===c.id&&slot.before===card.id&&<div className="kanban-slot"/>}
      <button type="button" className={'task-card'+(drag===card.id?' moving':'')+(selected===card.id?' selected':'')} data-card={card.id} draggable style={{borderLeftColor:c.color}}
        onDragStart={e=>{setDraft(null);e.dataTransfer.setData('text/plain',card.id);e.dataTransfer.effectAllowed='move';setDrag(card.id)}}
        onDragEnd={()=>{setDrag(null);setSlot(null)}} onClick={()=>{select(card.id);setOpened(card.id)}}
        onKeyDown={e=>{
          if(e.key==='Delete'&&selected===card.id){e.preventDefault();removeCard(card.id)}
          
        }}
        onContextMenu={e=>{e.preventDefault();setOptions(null);setDraft(null);e.currentTarget.focus();select(card.id);setMenu({id:card.id,x:Math.min(e.clientX,window.innerWidth-180),y:Math.min(e.clientY,window.innerHeight-100)})}}>
        <strong>{card.title}</strong><small><Clock3 size={13}/>{formatDue.format(new Date(card.due))}</small>
      </button></div>)}
    {drag&&slot?.column===c.id&&!slot.before&&<div className="kanban-slot"/>}
    {draft?.column===c.id ? editor():<button className="add-task" aria-label={'Додати таску в '+c.name} onClick={()=>{
      setDraft({column:c.id,card:{id:crypto.randomUUID(),title:'',due:localDay()+'T18:00'}})
    }}><Plus size={16}/>Таска</button>}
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
