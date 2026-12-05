import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import { localDay } from './TaskBoard'
import { TaskWindow } from './TaskWindow'
import type { Material, Phase, Task, TimelineContent } from './material'

const dayMs=86400000
const dayNumber=(iso:string)=>Date.parse(iso.slice(0,10)+'T00:00:00Z')/dayMs
const isoDay=(day:number)=>new Date(Math.floor(day)*dayMs).toISOString().slice(0,10)
const weekStart=(day:number)=>day-(new Date(day*dayMs).getUTCDay()+6)%7
const weekday=new Intl.DateTimeFormat('uk-UA',{weekday:'short',month:'short',timeZone:'UTC'})
type Row={id:string;title:string;start:number;end:number;task?:Task;board?:Material;color?:string;category?:string;phase?:Phase}
type Drag={row?:Row;mode:'pan'|'move'|'start'|'end';x:number;y:number;pointer:number;width:number;view:number;offset:number;moved:boolean}
type Props={content:TimelineContent;change(c:TimelineContent):void;boards:Material[];save(m:Material):void}

function range(row:Row,mode:Drag['mode'],offset:number){
  if(mode==='start')return [Math.min(row.end,row.start+offset),row.end]
  if(mode==='end')return [row.start,Math.max(row.start,row.end+offset)]
  return [row.start+offset,row.end+offset]
}
export function Timeline({content,change,boards,save}:Props){
  const [today,setToday]=useState(()=>dayNumber(localDay()))
  const [view,setView]=useState(()=>weekStart(today))
  const [opened,setOpened]=useState<string|null>(null)
  const [menu,setMenu]=useState<{id:string;x:number;y:number}|null>(null)
  const [phase,setPhase]=useState<Phase|null>(null)
  const [fold,setFold]=useState<Set<string>>(()=>new Set())
  const [preview,setPreview]=useState<Drag|null>(null)
  const gesture=useRef<Drag|null>(null)
  const grid=useRef<HTMLDivElement>(null)
  const tasks:Row[]=boards.flatMap(board=>board.content.kind==='tasks'?board.content.categories.flatMap(c=>c.cards.map(task=>{
    const day=dayNumber(task.due)
    return {id:task.id,title:task.title,start:day,end:day,task,board,color:c.color,category:c.name}
  })):[])
  const assigned=new Set(content.phases.flatMap(p=>p.taskIds??[]))
  const rows:Row[]=[]
  for(const p of content.phases){
    rows.push({id:p.id,title:p.title,start:dayNumber(p.start),end:dayNumber(p.end),phase:p})
    if(!fold.has(p.id))rows.push(...tasks.filter(t=>p.taskIds?.includes(t.id)))
  }
  rows.push(...tasks.filter(t=>!assigned.has(t.id)))
  const openRow=tasks.find(r=>r.id===opened)
  function update(row:Row,fields:Partial<Task>){
    const board=row.board
    if(board?.content.kind==='tasks')save({...board,content:{...board.content,categories:board.content.categories.map(c=>({...c,cards:c.cards.map(t=>t.id===row.id?{...t,...fields}:t)}))}})
  }
  const [edge,setEdge]=useState(0)
  useEffect(()=>{
    if(!edge)return
    const timer=window.setInterval(()=>{
      const g=gesture.current
      if(!g||g.mode==='pan')return
      g.offset+=edge;setView(first=>first+edge);setPreview({...g})
    },350)
    return ()=>window.clearInterval(timer)
  },[edge])
  function cancel(){
    setEdge(0)
    const g=gesture.current
    gesture.current=null
    if(g&&grid.current?.hasPointerCapture(g.pointer))grid.current.releasePointerCapture(g.pointer)
    if(g?.mode==='pan')setView(g.view)
    setPreview(null)
  }
  useEffect(()=>{
    const dismiss=(e:KeyboardEvent)=>{if(e.key==='Escape'){cancel();setMenu(null);setPhase(null)}}
    const outside=(e:globalThis.PointerEvent)=>{if(!(e.target as Element).closest('.task-menu'))setMenu(null)}
    const timer=window.setInterval(()=>setToday(dayNumber(localDay())),30000)
    window.addEventListener('blur',cancel);window.addEventListener('keydown',dismiss);window.addEventListener('pointerdown',outside,true)
    return ()=>{clearInterval(timer);window.removeEventListener('blur',cancel);window.removeEventListener('keydown',dismiss);window.removeEventListener('pointerdown',outside,true)}
  },[])
  function down(e:PointerEvent<HTMLElement>,row?:Row){
    if(e.button!==0||!e.isPrimary||gesture.current)return
    const hit=(e.target as Element).closest<HTMLElement>('[data-mode]')
    const mode=hit&&row?hit.dataset.mode as Drag['mode']:'pan'
    gesture.current={row,mode,x:e.clientX,y:e.clientY,pointer:e.pointerId,width:e.currentTarget.clientWidth,view,offset:0,moved:false}
    grid.current!.setPointerCapture(e.pointerId);e.preventDefault()
  }
  function move(e:PointerEvent){
    const g=gesture.current
    if(!g||e.pointerId!==g.pointer)return
    const dx=e.clientX-g.x
    if(!g.moved&&Math.hypot(dx,e.clientY-g.y)<4)return
    g.moved=true
    const days=7*dx/g.width
    if(g.mode==='pan')setView(g.view-days)
    else {
      const right=grid.current!.getBoundingClientRect().right
      setEdge(e.clientX>=right-3?1:e.clientX<=right-g.width+3?-1:0)
      g.offset=Math.round(days+view-g.view)
    }
    setPreview({...g})
  }
  function up(e:PointerEvent){
    const g=gesture.current
    if(!g||e.pointerId!==g.pointer)return
    move(e);gesture.current=null;setPreview(null);setEdge(0)
    if(g.mode==='pan'||!g.row)return
    const row=g.row
    if(!g.moved){
      if(row.task){setOpened(row.id)}
      if(row.phase)setPhase({...row.phase})
      return
    }
    const [a,b]=range(row,g.mode,g.offset)
    if(row.task)update(row,{due:isoDay(a)+row.task.due.slice(10)})
    else change({...content,phases:content.phases.map(p=>p.id===row.id?{...p,start:isoDay(a),end:isoDay(b)}:p)})
  }
  const pct=(day:number)=>(day-view)*100/7+'%'
  const now=today+.5
  function track(row?:Row){
    const [a,b]=row&&preview?.row?.id===row.id?range(row,preview.mode,preview.offset):[row?.start??0,row?.end??0]
    return <div className="time-track" style={{backgroundPositionX:((Math.floor(view)-view)*100/6)+'%'}} onPointerDown={e=>down(e,row)}>
      <i className="now-line" style={{left:pct(now)}}/>
      {row?.task&&<i className="due-path" style={{backgroundColor:row.color??'#888',left:pct(Math.min(now,a+.5)),width:Math.abs(a+.5-now)*100/7+'%'}}/>}
      {row&&b+1>view&&a<view+7&&<div className={'time-bar'+(row.task?' due':'')} data-mode="move"
        style={{left:pct(a),width:(b-a+1)*100/7+'%',borderLeftColor:row.color}} title={row.title}
        onContextMenu={e=>{if(row.task){e.preventDefault();setMenu({id:row.id,x:Math.min(e.clientX,innerWidth-120),y:Math.min(e.clientY,innerHeight-100)})}}}>
        {row.phase&&<i data-mode="start"/>}<span>{row.title}</span>{row.phase&&<i data-mode="end"/>}
      </div>}
    </div>
  }
  function commitPhase(){
    if(!phase||!phase.title.trim()||phase.end<phase.start)return
    const next={...phase,title:phase.title.trim()}
    const members=new Set(next.taskIds)
    const phases=content.phases.map(p=>p.id===next.id?next:{...p,taskIds:p.taskIds?.filter(id=>!members.has(id))})
    if(!phases.some(p=>p.id===next.id))phases.push(next)
    change({...content,phases});setPhase(null);setView(weekStart(dayNumber(next.start)))
  }
  function toggle(id:string){setFold(prev=>{const next=new Set(prev);if(next.has(id))next.delete(id);else next.add(id);return next})}
  return <section className="timeline">
    <div className="time-nav"><button aria-label="Попередній тиждень" onClick={()=>setView(view-7)}><ChevronLeft/></button>
      <input type="date" aria-label="Перейти до дати" value={isoDay(view)} onChange={e=>{if(e.target.value)setView(weekStart(dayNumber(e.target.value)))}}/>
      <button aria-label="Наступний тиждень" onClick={()=>setView(view+7)}><ChevronRight/></button><button onClick={()=>setView(weekStart(today))}>Сьогодні</button>
      <button onClick={()=>setPhase({id:crypto.randomUUID(),title:'',start:isoDay(view),end:isoDay(view)})}><Plus size={15}/>Етап</button></div>
    <div className="time-scroll"><div ref={grid} className="time-grid" onPointerMove={move} onPointerUp={up} onPointerCancel={cancel}
      onLostPointerCapture={()=>{if(gesture.current)cancel()}}>
      <div className="time-heading"><b>Етапи й дедлайни</b><div className="time-ruler" onPointerDown={e=>down(e)}>
        {Array.from({length:8},(_,i)=>{const d=Math.floor(view)+i
          return <small key={d} style={{left:pct(d)}}><span>{weekday.format(d*dayMs)}</span> <b className={d===today?'today':''}>{Number(isoDay(d).slice(-2))}</b></small>})}
      </div></div>
      {rows.map(row=><div className={'time-row'+(row.phase?' phase-row':'')} key={row.id}><div className="time-name">
        {row.phase&&<button aria-label="Згорнути або розгорнути етап" aria-expanded={!fold.has(row.id)} onClick={()=>toggle(row.id)}>{fold.has(row.id)?'▸':'▾'} {row.phase.title}</button>}
        {(!row.phase||content.labels?.[row.id])&&<input aria-label="Назва рядка" placeholder="Назва рядка" value={content.labels?.[row.id]??''} onChange={e=>change({...content,labels:{...content.labels,[row.id]:e.target.value}})}/>}
        <button onClick={()=>setView(weekStart(row.start))}>{row.task?row.category+' · '+isoDay(row.start):isoDay(row.start)+' — '+isoDay(row.end)}</button>
        {row.phase&&<button onClick={()=>setPhase({...row.phase!})}>Змінити етап</button>}
      </div>{track(row)}</div>)}
      <div className="time-row time-floor"><div/>{track()}</div>
    </div></div>
    {phase&&<form className="time-form" onSubmit={e=>{e.preventDefault();commitPhase()}}>
      <label>Назва етапу<input required autoFocus value={phase.title} onChange={e=>setPhase({...phase,title:e.target.value})}/></label>
      <label>Початок<input type="date" required value={phase.start} onChange={e=>setPhase({...phase,start:e.target.value})}/></label>
      <label>Кінець<input type="date" required min={phase.start} value={phase.end} onChange={e=>setPhase({...phase,end:e.target.value})}/></label>
      {tasks.length>0&&<details><summary>Таски етапу ({phase.taskIds?.length??0})</summary><div>{tasks.map(r=><label key={r.id}><input type="checkbox" checked={phase.taskIds?.includes(r.id)??false} onChange={e=>{
        const ids=phase.taskIds??[];setPhase({...phase,taskIds:e.target.checked?[...ids,r.id]:ids.filter(id=>id!==r.id)})
      }}/>{r.title}</label>)}</div></details>}
      <button>Зберегти</button><button type="button" onClick={()=>setPhase(null)}>Скасувати</button>
      {content.phases.some(p=>p.id===phase.id)&&<button type="button" onClick={()=>{change({...content,phases:content.phases.filter(p=>p.id!==phase.id)});setPhase(null)}}>Видалити етап</button>}
    </form>}
    {menu&&<div className="task-menu" style={{left:menu.x,top:menu.y}}><button onClick={()=>{const board=tasks.find(r=>r.id===menu.id)?.board;if(board?.content.kind==='tasks')save({...board,content:{...board.content,categories:board.content.categories.map(c=>({...c,cards:c.cards.filter(t=>t.id!==menu.id)}))}});setMenu(null)}}>Видалити таску</button></div>}
    {openRow?.task&&opened&&<TaskWindow key={opened} task={openRow.task} close={()=>setOpened(null)} update={fields=>update(openRow,fields)}/>}
  </section>
}
