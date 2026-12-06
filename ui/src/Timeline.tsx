import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { localDay } from './TaskBoard'
import { TaskWindow } from './TaskWindow'
import type { Material, Task } from './material'

const dayMs = 86400000
const dayNumber = (iso: string) => Date.parse(iso+'T00:00:00Z')/dayMs
const isoDay = (day: number) => new Date(Math.floor(day)*dayMs).toISOString().slice(0,10)
const weekStart = (day: number) => day-(new Date(day*dayMs).getUTCDay()+6)%7
const weekday = new Intl.DateTimeFormat('uk-UA',{weekday:'short',month:'short',timeZone:'UTC'})

type Row = {task:Task; board:Material; day:number; color?:string}
type Gesture = {
  row?:Row; pointer:number; button:number; x:number; y:number; width:number
  view:number; scrollTop:number; offset:number; edgeDays:number; moved:boolean
}
type Props = {boards:Material[]; save(material:Material):void}

export function Timeline({boards,save}:Props){
  const [today,setToday] = useState(() => dayNumber(localDay()))
  const [view,setView] = useState(() => weekStart(today))
  const [opened,setOpened] = useState<string|null>(null)
  const [menu,setMenu] = useState<{id:string;x:number;y:number}|null>(null)
  const [preview,setPreview] = useState<{id:string;offset:number}|null>(null)
  const [settling,setSettling] = useState<string|null>(null)
  const [panning,setPanning] = useState(false)
  const [edge,setEdge] = useState(0)
  const gesture = useRef<Gesture|null>(null)
  const rightPress = useRef<{taskId?:string; moved:boolean}|null>(null)
  const grid = useRef<HTMLDivElement>(null)
  const scroll = useRef<HTMLDivElement>(null)

  const rows:Row[] = boards.flatMap(board => board.content.kind === 'tasks' ?
    board.content.categories.flatMap(category => category.cards.map(task => ({
      task, board, day:dayNumber(task.due), color:category.color
    }))) : [])
  const openRow = rows.find(row => row.task.id === opened)

  function changeTask(row:Row, edit:(task:Task)=>Task|null){
    const {board} = row
    if(board.content.kind !== 'tasks')return
    const categories = board.content.categories.map(category => ({
      ...category,
      cards:category.cards.flatMap(task => {
        const next = task.id === row.task.id ? edit(task) : task
        return next ? [next] : []
      })
    }))
    save({...board,content:{...board.content,categories}})
  }

  useEffect(() => {
    if(!edge)return
    const timer = window.setInterval(() => {
      const drag = gesture.current
      if(!drag?.row)return
      drag.edgeDays += edge
      drag.offset += edge
      setView(first => first+edge)
      setPreview({id:drag.row.task.id,offset:drag.offset})
    },350)
    return () => clearInterval(timer)
  },[edge])

  function cancel(){
    const drag = gesture.current
    gesture.current = null
    if(drag && grid.current?.hasPointerCapture(drag.pointer))grid.current.releasePointerCapture(drag.pointer)
    if(drag && !drag.row){
      setView(drag.view)
      if(drag.button === 1 && scroll.current)scroll.current.scrollTop = drag.scrollTop
    }
    setEdge(0)
    setPanning(false)
    setPreview(null)
  }

  useEffect(() => {
    function dismiss(e:KeyboardEvent){
      if(e.key === 'Escape'){cancel();setMenu(null)}
    }
    function outside(e:globalThis.PointerEvent){
      if(e.target instanceof Element && !e.target.closest('.task-menu'))setMenu(null)
    }
    const timer = window.setInterval(() => setToday(dayNumber(localDay())),30000)
    window.addEventListener('blur',cancel)
    window.addEventListener('keydown',dismiss)
    window.addEventListener('pointerdown',outside,true)
    return () => {
      clearInterval(timer)
      window.removeEventListener('blur',cancel)
      window.removeEventListener('keydown',dismiss)
      window.removeEventListener('pointerdown',outside,true)
    }
  },[])

  useEffect(() => {
    const node = grid.current!
    function wheel(e:WheelEvent){
      if(e.ctrlKey)return
      e.preventDefault()
      if(gesture.current)return
      const delta = Math.abs(e.deltaX)>Math.abs(e.deltaY)?e.deltaX:e.deltaY
      const extent = e.shiftKey ? scroll.current!.clientHeight : node.clientWidth
      const pixels = delta*(e.deltaMode===1?16:e.deltaMode===2?extent:1)
      if(e.shiftKey){
        scroll.current!.scrollTop += pixels
        return
      }
      setSettling(null)
      setView(first => first+pixels*7/Math.max(1,extent))
    }
    node.addEventListener('wheel',wheel,{passive:false})
    return () => node.removeEventListener('wheel',wheel)
  },[])

  function down(e:PointerEvent<HTMLDivElement>){
    if(!e.isPrimary || e.button>2 || gesture.current)return
    const target = (e.target as Element).closest<HTMLElement>('[data-task-id]')
    const taskId = target?.dataset.taskId
    rightPress.current = e.button===2?{taskId,moved:false}:null
    const row = e.button===0 ? rows.find(row => row.task.id === taskId) : undefined
    setSettling(null)
    setMenu(null)
    gesture.current = {row,pointer:e.pointerId,button:e.button,x:e.clientX,y:e.clientY,
      width:Math.max(1,e.currentTarget.clientWidth),view,scrollTop:scroll.current!.scrollTop,
      offset:0,edgeDays:0,moved:false}
    e.currentTarget.setPointerCapture(e.pointerId)
    e.preventDefault()
  }

  function move(e:PointerEvent<HTMLDivElement>){
    const drag = gesture.current
    if(!drag || e.pointerId!==drag.pointer)return
    const dx = e.clientX-drag.x, dy = e.clientY-drag.y
    if(!drag.moved && Math.hypot(dx,dy)<4)return
    drag.moved = true
    if(rightPress.current)rightPress.current.moved = true
    const days = dx*7/drag.width
    if(!drag.row){
      setPanning(true)
      setView(drag.view-days)
      if(drag.button===1 && scroll.current)scroll.current.scrollTop = drag.scrollTop-dy
      return
    }
    const rect = e.currentTarget.getBoundingClientRect()
    setEdge(e.clientX>=rect.right-3?1:e.clientX<=rect.left+3?-1:0)
    drag.offset = days+drag.edgeDays
    setPreview({id:drag.row.task.id,offset:drag.offset})
  }

  function up(e:PointerEvent<HTMLDivElement>){
    const drag = gesture.current
    if(!drag || e.pointerId!==drag.pointer)return
    move(e)
    gesture.current = null
    setPanning(false)
    setPreview(null)
    setEdge(0)
    if(!drag.row)return
    const row = drag.row
    if(!drag.moved){setOpened(row.task.id);return}
    setSettling(row.task.id)
    const day = row.day+Math.round(drag.offset)
    if(day!==row.day)changeTask(row,task => ({...task,due:isoDay(day)}))
  }

  function navigate(day:number){
    setSettling(null)
    setView(day)
  }

  const pct = (day:number) => (day-view)*100/7+'%'
  const now = today+.5
  function track(row?:Row){
    const dragged = row && preview?.id===row.task.id
    const day = row ? row.day+(dragged?preview.offset:0) : 0
    const center = day+.5
    return <div key={row?.task.id??'floor'} className={row?'time-track':'time-track time-floor'}
      style={{backgroundPositionX:((Math.floor(view)-view)*100/6)+'%'}}>
      <i className="now-line" style={{left:pct(now)}}/>
      {row&&<i className="due-path" style={{backgroundColor:row.color??'#888',
        left:pct(Math.min(now,center)),width:Math.abs(center-now)*100/7+'%'}}/>}
      {row&&day+1>view&&day<view+7&&<button type="button"
        className={'time-bar'+(dragged?' lifted':settling===row.task.id?' settling':'')}
        data-task-id={row.task.id} style={{left:pct(day),borderLeftColor:row.color}} title={row.task.title}
        onClick={e=>{if(e.detail===0)setOpened(row.task.id)}}>
        <span>{row.task.title}</span>
      </button>}
    </div>
  }

  return <section className="timeline">
    <div className="time-nav">
      <button aria-label="Попередній тиждень" onClick={()=>navigate(view-7)}><ChevronLeft/></button>
      <input type="date" aria-label="Перейти до дати" value={isoDay(view)}
        onChange={e=>{if(e.target.value)navigate(weekStart(dayNumber(e.target.value)))}}/>
      <button aria-label="Наступний тиждень" onClick={()=>navigate(view+7)}><ChevronRight/></button>
      <button onClick={()=>navigate(weekStart(today))}>Сьогодні</button>
    </div>
    <div className="time-scroll" ref={scroll}>
      <div ref={grid} className={'time-grid'+(panning?' panning':'')} onPointerDown={down} onPointerMove={move}
        onPointerUp={up} onPointerCancel={cancel} onLostPointerCapture={()=>{if(gesture.current)cancel()}}
        onAuxClick={e=>{if(e.button===1)e.preventDefault()}}
        onContextMenu={e=>{
          const press = e.button===2?rightPress.current:null
          rightPress.current = null
          e.preventDefault()
          if(press?.moved)return
          const taskId = press?.taskId??(e.target as Element).closest<HTMLElement>('[data-task-id]')?.dataset.taskId
          if(taskId)setMenu({id:taskId,x:Math.min(e.clientX,innerWidth-160),y:Math.min(e.clientY,innerHeight-100)})
        }}>
        <div className="time-ruler">
          {Array.from({length:8},(_,index)=>{
            const day = Math.floor(view)+index
            return <small key={day} style={{left:pct(day)}}><span>{weekday.format(day*dayMs)}</span>
              <b className={day===today?'today':''}>{Number(isoDay(day).slice(-2))}</b></small>
          })}
        </div>
        {rows.map(track)}
        {track()}
      </div>
    </div>
    {menu&&<div className="task-menu" style={{left:menu.x,top:menu.y}}><button onClick={()=>{
      const row = rows.find(row => row.task.id===menu.id)
      if(row)changeTask(row,()=>null)
      setMenu(null)
    }}>Видалити таску</button></div>}
    {openRow&&<TaskWindow key={openRow.task.id} task={openRow.task} close={()=>setOpened(null)}
      update={fields=>changeTask(openRow,task=>({...task,...fields}))}/>}
  </section>
}
