import { useEffect, useRef, useState } from 'react'
import type { Task } from './material'

export function TaskWindow({task,update,close}:{task:Task;update(fields:Partial<Task>):void;close():void}) {
  const dialog=useRef<HTMLDialogElement>(null)
  const [title,setTitle]=useState(task.title)
  const [due,setDue]=useState(task.due)
  useEffect(()=>{const node=dialog.current!;node.showModal();return ()=>node.close()},[])
  return <dialog ref={dialog} className="task-window" aria-label={task.title}
    onCancel={e=>{e.preventDefault();close()}} onClick={e=>{if(e.target===dialog.current)close()}}>
    <div><header>
      <label>Назва<input value={title} onChange={e=>{
        const value=e.target.value
        setTitle(value)
        if(value.trim())update({title:value.trim()})
      }} onBlur={()=>setTitle(task.title)}/></label>
      <label>Дедлайн<input type="date" max="9999-12-31" value={due} onChange={e=>{
        const value=e.target.value
        setDue(value)
        if(value && e.target.validity.valid)update({due:value})
      }} onBlur={()=>setDue(task.due)}/></label>
      <button aria-label="Закрити" onClick={close}>×</button>
    </header>
    <label>Нотатка<textarea autoFocus value={task.note??''} onChange={e=>update({note:e.target.value})}/></label></div>
  </dialog>
}
