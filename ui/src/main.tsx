import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { ArrowDownToLine, Check, ChevronRight, CircleAlert, ClipboardPaste, Crosshair, FileImage, Folder, Grid3X3, Hand, ImagePlus, LayoutDashboard, LoaderCircle, Maximize, Minus, MousePointer2, PanelLeftClose, PanelLeftOpen, Pencil, Plus, Settings2, Trash2, Type, X } from 'lucide-react'
import { Canvas, type CanvasTools, type Point } from './Canvas'
import { blank, call, gridSizeCm, type Board, type BoardTool, type ImportResult, type Item, type Level, type Photo, type Project, type Recent } from './model'
import { ProjectSaver } from './save'
import { Circle, Square, MoveUpRight, Slash, Table2 } from 'lucide-react'
import { moveSelection, withoutItem } from './boardGeometry'
import { LevelTree } from './LevelTree'
import { ProjectLibrary } from './ProjectLibrary'
import { DocumentEditor } from './DocumentEditor'
import { TableEditor } from './TableEditor'
import { isTable, materialNames, newMaterial, type Content, type Material } from './material'
import './style.css'
import './materials.css'
import { TaskBoard } from './TaskBoard'
import { Timeline } from './Timeline'
import './planning.css'

const boardTools = [
  ['select','Вибір (V)',MousePointer2], ['pan','Рука (H)',Hand], ['line','Лінія',Slash],
  ['arrow','Стрілка',MoveUpRight], ['ink','Олівець',Pencil], ['text','Текст (T)',Type],
  ['rect','Прямокутник',Square], ['circle','Коло',Circle]
] as const

function Brand() { return <span className="brand"><img className="mark" src="/app-icon.png" alt=""/>GameDevDesk</span> }
function Tool({title,children,action,active,disabled}:{title:string;children:ReactNode;action():void;active?:boolean;disabled?:boolean}) {
  return <button type="button" className={'tool '+(active?'active':'')} title={title} aria-label={title} aria-pressed={active} disabled={disabled} onClick={action}>{children}</button>
}
function GridSizeField({size,commit}:{size:number;commit(value:number):void}) {
  const [draft,setDraft]=useState<string|null>(null)

  function finish(){
    const text=draft?.trim()??''
    const value=Number(text)
    setDraft(null)
    if(/^\d+$/.test(text)&&Number.isSafeInteger(value)&&value>=1&&value!==size)commit(value)
  }

  return <label className="grid-size-field">
    <input type="text" inputMode="numeric" aria-label="Сторона клітинки сітки в сантиметрах"
      value={draft??size} onChange={e=>setDraft(e.currentTarget.value)} onBlur={finish}
      onFocus={e=>e.currentTarget.select()} onKeyDown={e=>{
        if(e.nativeEvent.isComposing)return
        if(e.key==='Enter'){e.preventDefault();e.currentTarget.blur()}
        if(e.key==='Escape'){e.preventDefault();e.stopPropagation();setDraft(null)}
      }}/>
    <span aria-hidden="true">см</span>
  </label>
}
type Dialog = { kind:'project'|'level'|'edit'|'document'|'rename'|'renameLevel'|'renameProject'; title:string; initial:string; targetId?:string; allowEmpty?:boolean }
function EntryDialog({dialog,submit,close}:{dialog:Dialog;submit(value:string):void;close():void}) {
  const [value,setValue]=useState(dialog.initial)
  const multiline=dialog.kind==='edit'
  const allowEmpty=multiline && dialog.allowEmpty
  function send(e:FormEvent){e.preventDefault(); if(allowEmpty || value.trim()) submit(value.trim())}
  return <div className="scrim"><form className="dialog" role="dialog" aria-modal="true" aria-label={dialog.title} onSubmit={send}
    onKeyDown={e=>{if(e.key==='Escape') close(); if(multiline && e.ctrlKey && e.key==='Enter') send(e)}}>
    <div className="row between"><h2>{dialog.title}</h2><Tool title="Скасувати" action={close}><X/></Tool></div>
    <label>{multiline?'Текст':'Назва'}{multiline?<textarea autoFocus rows={4} maxLength={4000} value={value} onChange={e=>setValue(e.target.value)}/>:
      <input autoFocus placeholder="Введи назву" maxLength={100} value={value} onChange={e=>setValue(e.target.value)}/>}</label>
    {dialog.kind==='project'&&<p className="muted">Далі вибери, де зберігати папку цієї гри.</p>}
    <div className="row end"><button type="button" onClick={close}>Скасувати</button><button className="primary" disabled={!allowEmpty && !value.trim()}>{dialog.kind==='project'?'Вибрати папку…':'Зберегти'}</button></div>
  </form></div>
}

function App(){
  const [recent,setRecent]=useState<Recent[]>([])
  const [project,setProject]=useState<Project|null>(null)
  const current=useRef<Project|null>(null)
  const [levelId,setLevelId]=useState(''), activeId=useRef('')
  const [materialId,setMaterialId]=useState<string|null>(null)
  const [linkedRowId,setLinkedRowId]=useState<string|null>(null)
  const [expanded,setExpanded]=useState<Set<string>>(() => new Set())
  const [selection,setSelection]=useState<ReadonlySet<string>>(()=>new Set())
  const selected=selection.size===1?selection.values().next().value??null:null
  const [temporaryHand,setTemporaryHand]=useState(false)
  function select(id:string|null){setSelection(new Set(id?[id]:[]))}
  const [tool,setTool]=useState<BoardTool>('select'), [sidebar,setSidebar]=useState(true)
  const [dialog,setDialog]=useState<Dialog|null>(null)
  const [error,setError]=useState(''), [busy,setBusy]=useState(false), working=useRef(false)
  const [status,setStatus]=useState<'dirty'|'saved'|'error'>('saved')
  const [saver]=useState(()=>new ProjectSaver(setStatus,e=>setError(e.message)))
  const orderWrite=useRef(0)
  const imports = useRef(new Set<Promise<void>>())
  const [importCount,setImportCount] = useState(0)
  const undoHistory=useRef(new Map<string, Item[][]>())
  const editGroup=useRef<string|null>(null)
  const canvas=useRef<CanvasTools>(null)
  const level=project?.levels.find(l=>l.id===levelId)
  const material=project?.materials.find(m=>m.id===materialId)
  const item=material ? undefined : level?.board.items.find(i=>i.id===selected)
  function install(p:Project|null){current.current=p;setProject(p)}
  function choose(id:string, page:string|null=null, row:string|null=null){
    editGroup.current=null
    activeId.current=id;setLevelId(id);setMaterialId(page);setLinkedRowId(row)
    select(null)
    setTemporaryHand(false)
    if(!id)setTool('select')
    if (id) setExpanded(previous => new Set([...previous,id]))
    else setExpanded(new Set())
  }
  function saveMaterial(next:Material){
    const p=current.current!
    const existing=p.materials.find(m=>m.id===next.id)
    if(existing)next={...next,position:existing.position}
    else {
      const owner=p.levels.find(l=>l.id===next.levelId)!
      const lastPosition=p.materials.reduce((position,m)=>m.levelId===owner.id?Math.max(position,m.position):position,owner.boardPosition)
      next={...next,position:lastPosition+1}
    }
    const materials=existing?p.materials.map(m=>m.id===next.id?next:m):[...p.materials,next]
    install({...p,materials})
    saver.queue('material/'+next.id,()=>call('saveMaterial',{material:next}))
  }
  function changeContent(content:Content){
    if(material)saveMaterial({...material,content})
  }
  function removeMaterial(target:Material){
    if(!window.confirm('Видалити матеріал «'+target.name+'» разом із вмістом?'))return
    void run(async()=>{
      await saver.flush()
      await call('removeMaterial',{id:target.id})
      const p=current.current!
      install({...p,materials:p.materials.filter(m=>m.id!==target.id)})
      if(materialId===target.id)choose(target.levelId)
    })
  }
  function renameMaterial(target:Material){
    setDialog({kind:'rename',title:'Перейменувати матеріал',initial:target.name,targetId:target.id})
  }
  function renameLevel(target:Level){
    setDialog({kind:'renameLevel',title:'Перейменувати рівень',initial:target.name,targetId:target.id})
  }
  function removeLevel(target:Level){
    if(working.current || (current.current?.levels.length??0)<=1)return
    if(!window.confirm('Видалити рівень «'+target.name+'» разом із дошкою та всіма матеріалами?'))return
    canvas.current?.finishText()
    canvas.current?.cancelGesture()
    void run(async()=>{
      await finishImports()
      await saver.flush()
      await call('removeLevel',{id:target.id})
      const p=current.current!
      const index=p.levels.findIndex(l=>l.id===target.id)
      const levels=p.levels.filter(l=>l.id!==target.id)
      const materials=p.materials.filter(m=>m.levelId!==target.id)
      undoHistory.current.delete(target.id)
      install({...p,levels,materials})
      setExpanded(previous=>{const next=new Set(previous);next.delete(target.id);return next})
      if(activeId.current===target.id){
        const next=levels[Math.min(index,levels.length-1)]
        choose(next.id,next.board.hidden?materials.find(m=>m.levelId===next.id)?.id:null)
      }
    })
  }
  function orderLevels(order:string[]){
    const p=current.current!
    const levels=new Map(p.levels.map(level=>[level.id,level]))
    install({...p,levels:order.map(id=>levels.get(id)!)})
    saver.queue('level-order',()=>call('orderLevels',{order}))
  }
  function orderPages(id:string,order:string[]){
    const p=current.current!
    const positions=new Map(order.map((page,index)=>[page,index]))
    install({...p,levels:p.levels.map(l=>l.id===id?{...l,boardPosition:positions.get('board')!}:l),
      materials:p.materials.map(m=>m.levelId===id?{...m,position:positions.get(m.id)!}:m).sort((a,b)=>a.position-b.position)})
    saver.queue('page-order/'+ ++orderWrite.current,()=>call('orderPages',{id,order}))
  }
  function toggleBoard(id:string,visible:boolean){
    if(!visible&&!window.confirm('Видалити дошку та її вміст?'))return
    void run(async()=>{
      await finishImports()
      undoHistory.current.delete(id)
      change(()=>visible?blank():{...blank(),hidden:true},id)
      if(visible||(id===activeId.current&&!materialId)){
        const next=visible?undefined:current.current?.materials.find(m=>m.levelId===id)?.id
        choose(id,next)
      }
    })
  }
  function change(fn:(board:Board)=>Board, id=activeId.current, history: boolean|string=false){
    const p=current.current
    const active=p?.levels.find(l=>l.id===id)
    if(!p||!active)return
    const board=fn(active.board)
    if(board===active.board)return
    if(history){
      if(typeof history!=='string'||editGroup.current!==history){
        const stack=undoHistory.current.get(id)??[]
        stack.push(active.board.items)
        if(stack.length>100)stack.shift()
        undoHistory.current.set(id,stack)
      }
      editGroup.current=typeof history==='string'?history:null
    }
    install({...p,levels:p.levels.map(l=>l.id===id?{...l,board}:l)})
    const savedBoard = { ...board, items:board.items.filter(i => i.kind !== 'image' || !!i.key) }
    saver.queue('board/'+id,()=>call('save',{id,board:savedBoard}))
  }
  function updateItem(id:string,fn:(item:Item)=>Item,group?:string){
    change(b=>({...b,items:b.items.map(i=>i.id===id?fn(i):i)}),activeId.current,group??true)
  }
  function undo(){
    canvas.current?.cancelGesture()
    editGroup.current=null
    const stack=undoHistory.current.get(activeId.current)
    if(!stack)return
    change(board=>{
      while(stack.length){
        const items=stack.pop()!
        if(items.length===board.items.length&&items.every((item,index)=>item===board.items[index]))continue
        select(null)
        return {...board,items}
      }
      return board
    })
  }
  async function run(task:()=>Promise<void>){
    if(working.current)return
    working.current=true;setBusy(true);setError('')
    try{await task()}catch(e){setError((e as Error).message)}finally{working.current=false;setBusy(false)}
  }
  function open(action:'open'|'recent'|'create',data={}){
    void run(async()=>{
      const p=await call<Project|null>(action,data)
      if(p){undoHistory.current.clear();install(p);choose(p.levels[0].id);setDialog(null);setStatus('saved')}
    })
  }
  function home(){canvas.current?.finishText();void run(async()=>{await finishImports();await saver.flush();const list=await call<Recent[]>('leave');undoHistory.current.clear();install(null);choose('');setRecent(list)})}
  useEffect(()=>{
    void run(async()=>{
      const startup=await call<{recent:Recent[];session?:{File:string;LevelId:string;MaterialId:string|null}}>('home')
      setRecent(startup.recent)
      if(!startup.session)return
      const session=startup.session
      const p=await call<Project>('recent',{file:session.File})
      const level=p.levels.find(l=>l.id===session.LevelId)??p.levels[0]
      const page=p.materials.find(m=>m.id===session.MaterialId&&m.levelId===level.id)
      install(p);choose(level.id,page?.id)
    })
  },[])
  function addPage(parentId:string,kind:Content['kind']){
    if(kind==='document'){add('document',parentId);return}
    const names = new Set(current.current!.materials.filter(m => m.levelId === parentId).map(m => m.name))
    let name:string = materialNames[kind]
    for (let index = 2; names.has(name); index++) name = materialNames[kind] + ' ' + index
    const table = newMaterial(parentId, name, kind)
    saveMaterial(table)
    choose(parentId, table.id)
  }
  function add(kind:'project'|'level'|'document',targetLevelId=levelId){
    setDialog({kind,title:{project:'Новий проєкт',level:'Новий рівень',document:'Новий документ'}[kind],initial:'',targetId:targetLevelId})
  }
  function edit(id:string){
    const i=level?.board.items.find(o=>o.id===id)
    if(!i || (i.kind!=='image' && i.kind!=='text'))return
    select(id);setDialog({kind:'edit',title:'Редагувати підпис',allowEmpty:i.kind==='image',initial:i.kind==='text'?i.text:i.name})
  }
  function submit(value:string){
    if(!dialog)return
    if(dialog.kind==='project'){open('create',{name:value});return}
    if(dialog.kind==='renameProject'){
      const file=dialog.targetId!
      void run(async()=>{
        setRecent(await call<Recent[]>('renameProject',{file,name:value}))
        setDialog(null)
      })
      return
    }
    if(dialog.kind==='document'){
      const next=newMaterial(dialog.targetId!,value,dialog.kind)
      saveMaterial(next);choose(next.levelId,next.id);setDialog(null);return
    }
    if(dialog.kind==='rename'){
      const target=current.current?.materials.find(m=>m.id===dialog.targetId)
      if(target)saveMaterial({...target,name:value})
      setDialog(null);return
    }
    if(dialog.kind==='renameLevel'){
      const id=dialog.targetId!
      void run(async()=>{
        await call('renameLevel',{id,name:value})
        const p=current.current!
        install({...p,levels:p.levels.map(l=>l.id===id?{...l,name:value}:l)})
        setDialog(null)
      })
      return
    }
    if(dialog.kind==='level'){
      void run(async()=>{await saver.flush();const id=await call<string>('addLevel',{name:value});const p=current.current!
        install({...p,levels:[...p.levels,{id,name:value,board:blank(),boardPosition:0}]});choose(id);setDialog(null)})
      return
    }
    if(dialog.kind==='edit' && selected){updateItem(selected,i=>i.kind==='text'?{...i,text:value}:i.kind==='image'?{...i,name:value}:i)}
    setDialog(null)
  }
  async function finishImports(){
    await Promise.all(imports.current)
  }
  function trackImport(task:Promise<void>){
    const tracked=task.catch(e=>setError(e instanceof Error?e.message:String(e)))
    imports.current.add(tracked)
    setImportCount(imports.current.size)
    void tracked.then(()=>{
      imports.current.delete(tracked)
      setImportCount(imports.current.size)
    })
  }
  function importImages(action:'images'|'paste'|'drop', files?:File[], target?:Point){
    if(working.current || !canvas.current)return
    const owner=activeId.current
    const point=target??canvas.current.center()
    function photo(id:string,key:string,w:number,h:number,index:number):Photo {
      const ratio=Math.min(1,320/w,260/h), width=w*ratio, height=h*ratio
      return {id,kind:'image',key,name:'',width,height,
        x:point.x+(index%3)*350-(target?0:width/2),y:point.y+Math.floor(index/3)*310-(target?0:height/2)}
    }
    async function dropFile(file:File,index:number){
      const id=crypto.randomUUID()
      const url=URL.createObjectURL(file)
      const image=new Image()
      let placed=false
      image.onload=()=>{
        const item=photo(id,'',image.naturalWidth,image.naturalHeight,index)
        change(b=>({...b,items:[...b.items,{...item,localImage:image}]}),owner,true)
        placed=true
      }
      image.src=url
      try{
        const result=await call<ImportResult>('drop',{},[file])
        const entry=result.entries[0]
        if(!entry)throw new Error(result.errors.join('\n') || 'Не вдалося додати '+file.name)
        const saved=photo(id,entry.key,entry.width,entry.height,index)
        if(placed){
          const finalized=new WeakMap<Item,Item>()
          function finalize(items:Item[]){
            return items.map(item=>{
              if(item.id!==id||item.kind!=='image')return item
              const existing=finalized.get(item)
              if(existing)return existing
              const {localImage,...latest}=item
              const result={...latest,key:entry.key}
              finalized.set(item,result)
              return result
            })
          }
          const stack=undoHistory.current.get(owner)
          if(stack)undoHistory.current.set(owner,stack.map(finalize))
          change(b=>({...b,items:finalize(b.items)}),owner)
        }else change(b=>({...b,items:[...b.items,saved]}),owner,true)
      }catch(error){
        if(placed){
          const stack=undoHistory.current.get(owner)
          if(stack)undoHistory.current.set(owner,stack.map(items=>items.some(item=>item.id===id)
            ? withoutItem({view:blank().view,items},id).items:items))
          change(b=>withoutItem(b,id),owner)
        }
        throw error
      }finally{
        image.onload=null
        URL.revokeObjectURL(url)
      }
    }
    if(action==='drop' && files){
      let next=0
      async function worker(){
        while(next<files!.length){
          const index=next++
          try{await dropFile(files![index],index)}catch(e){setError(String(e))}
        }
      }
      for(let i=0;i<Math.min(3,files.length);i++)trackImport(worker())
      return
    }
    trackImport((async()=>{
      const result=await call<ImportResult|null>(action)
      if(!result)return
      const items=result.entries.map((e,i)=>photo(crypto.randomUUID(),e.key,e.width,e.height,i))
      if(items.length)change(b=>({...b,items:[...b.items,...items]}),owner,true)
      if(result.errors.length)setError(result.errors.join('\n'))
    })())
  }
  function discard(id:string){change(b=>withoutItem(b,id),activeId.current,true);select(null)}
  function remove(){
    if(!selection.size)return
    change(board=>Array.from(selection).reduce(withoutItem,board),activeId.current,true)
    select(null)
  }
  function commitDrawing(next:Item,create=false){
    if(create){change(b=>({...b,items:[...b.items,next]}),activeId.current,true);return}
    updateItem(next.id,()=>next)
  }
  function moveBoardItems(ids:ReadonlySet<string>,by:Point){
    change(board=>{
      const items=moveSelection(board.items,ids,by)
      return items.every((item,index)=>item===board.items[index])?board:{...board,items}
    },activeId.current,true)
  }
  function activateTool(next:BoardTool){
    canvas.current?.finishText()
    canvas.current?.cancelGesture()
    setTool(next)
    if(next!=='select'&&next!=='pan')select(null)
  }
  useEffect(()=>{
    function onKey(e:KeyboardEvent){
      if(working.current||dialog||!current.current||e.isComposing||e.key==='Process')return
      if(e.ctrlKey&&!e.altKey&&!e.metaKey&&e.code==='KeyS'){
        e.preventDefault()
        canvas.current?.finishText()
        void saver.flush().catch(()=>{})
        return
      }
      if(!material && !level?.board.hidden && e.key==='Escape'){
        activateTool('select')
        select(null)
        return
      }
      if(material||level?.board.hidden||(e.target instanceof HTMLElement&&e.target.closest('input:not([type=range]),textarea,select,[contenteditable]')))return
      if(e.altKey||e.metaKey)return
      if(e.ctrlKey){
        if(e.shiftKey)return
        switch(e.code){
          case 'KeyA':
            e.preventDefault()
            activateTool('select')
            setSelection(new Set(level?.board.items.map(item=>item.id)))
            break
          case 'KeyZ': e.preventDefault();undo();break
          case 'KeyV': e.preventDefault();importImages('paste');break
        }
        return
      }
      switch(e.code){
        case 'Delete': e.preventDefault();remove();break
        case 'KeyT': e.preventDefault();activateTool('text');break
        case 'KeyH': e.preventDefault();activateTool('pan');break
        case 'KeyV': e.preventDefault();activateTool('select');break
        case 'KeyF': e.preventDefault();canvas.current?.fit();break
      }
    }
    function close(){
      if(working.current){setError('Зачекай, доки завершиться поточна операція, і закрий вікно ще раз.');return}
      if(dialog){setError('Збережи або скасуй введення перед закриттям.');return}
      canvas.current?.finishText()
      void run(async()=>{await finishImports();await saver.flush();await call('close',{levelId,materialId})})
    }
    window.addEventListener('keydown',onKey);window.addEventListener('desk-close',close)
    return ()=>{window.removeEventListener('keydown',onKey);window.removeEventListener('desk-close',close)}
  })
  return <>
    {!project ? <main className="home" inert={busy || !!dialog}>
      <header className="home-top"><Brand/><span className="version">v0.9.1</span></header>
      <ProjectLibrary projects={recent} create={()=>add('project')} openFile={()=>open('open')}
        openProject={file=>open('recent',{file})}
        renameProject={entry=>setDialog({kind:'renameProject',title:'Перейменувати проєкт',initial:entry.Title,targetId:entry.File})}/>
      <footer className="home-footer"><span className="light"/>Локальний робочий простір</footer>
    </main> : level && <main className="studio" inert={busy || !!dialog}>
      <header className="studio-top">
        <Tool title={sidebar?'Згорнути список рівнів':'Показати рівні'} action={()=>setSidebar(!sidebar)}>
          {sidebar?<PanelLeftClose/>:<PanelLeftOpen/>}
        </Tool>
        <Brand/><span className="divider"/><button className="crumb" onClick={home}><LayoutDashboard/>Проєкти</button><ChevronRight size={14}/><b>{project.title}</b>
        <span className={'save '+status}>{status==='saved'?<Check/>:status==='dirty'?<ArrowDownToLine/>:<CircleAlert/>}{importCount?'Імпорт зображень…':status==='saved'?'Збережено':status==='dirty'?'Збереження…':'Помилка збереження'}</span>
        {status==='error'&&<button onClick={()=>void run(()=>saver.flush())}>Повторити</button>}</header>
      <div className="workspace">{sidebar&&<aside><div className="aside-title"><span>Рівні</span><Tool title="Додати рівень" action={()=>add('level')}><Plus/></Tool></div>
        <LevelTree project={project} levelId={levelId} materialId={materialId} expanded={expanded} choose={choose}
          renameLevel={renameLevel} removeLevel={removeLevel} orderLevels={orderLevels} orderPages={orderPages} renameMaterial={renameMaterial}
          removeMaterial={removeMaterial} toggleBoard={toggleBoard} collapse={id=>setExpanded(previous=>{const next=new Set(previous);next.delete(id);return next})}
          addPage={addPage}/>
        <div className="aside-foot"><Folder size={14}/>Локальний проєкт</div></aside>}
        <section className="board-area">
          {material?.content.kind==='document'?<DocumentEditor key={material.id} content={material.content} media={project.media} tables={project.materials.filter(isTable)}
            change={changeContent}
            openRow={(id,row)=>{const table=project.materials.find(m=>m.id===id);if(table)choose(table.levelId,id,row)}}/>:
           material?.content.kind==='table'?<TableEditor key={material.id} content={material.content} change={changeContent} linkedRowId={linkedRowId}/>:
           material?.content.kind==='tasks'?<TaskBoard key={material.id} content={material.content} change={changeContent}/>:
           material?.content.kind==='timeline'?<Timeline key={material.id}
             boards={project.materials.filter(m=>m.levelId===level.id)} save={saveMaterial}/>:
           level.board.hidden?<div className="surface"><button className="restore-board" onClick={()=>toggleBoard(levelId,true)}><Plus/>Додати дошку</button></div>:
           <div className="surface"><Canvas key={levelId} ref={canvas} board={level.board} media={project.media} selected={selected} selection={selection} selectMany={ids=>setSelection(new Set(ids))} pointerPan={setTemporaryHand} tool={tool} select={select}
            commit={commitDrawing} move={moveBoardItems} usePointer={()=>setTool('select')} discard={discard} edit={edit} view={view=>change(b=>({...b,view}))} drop={(f,p)=>importImages('drop',f,p)}/>
            <div className="bottom-docks">
            <div role="toolbar" aria-label="Інструменти дошки" className="tool-panel board-dock">
              {boardTools.map(([id,label,Icon])=><Tool key={id} title={label} active={id===(temporaryHand?'pan':tool)} action={()=>activateTool(id)}><Icon/></Tool>)}
              <Tool title="Додати зображення" action={()=>importImages('images')}><ImagePlus/></Tool>
              <Tool title="Вставити з буфера (Ctrl+V)" action={()=>importImages('paste')}><ClipboardPaste/></Tool><i/><Tool title="Зменшити" action={()=>canvas.current?.zoom(1/1.25)}><Minus/></Tool><span>{Math.round(level.board.view.scale*100)}%</span><Tool title="Збільшити" action={()=>canvas.current?.zoom(1.25)}><Plus/></Tool><i/><Tool title="Вмістити дошку (F)" action={()=>canvas.current?.fit()}><Maximize/></Tool></div>
            <div className="tool-panel board-settings" role="group" aria-label="Вигляд дошки">
              <Tool title="Сітка" active={!!level.board.grid} action={()=>change(board=>({...board,grid:!board.grid}))}><Grid3X3/></Tool>
              <i/>
              <Tool title="Зменшити клітинку сітки на 1 см" disabled={gridSizeCm(level.board)===1}
                action={()=>change(board=>({...board,gridSizeCm:Math.max(1,gridSizeCm(board)-1)}))}><Minus/></Tool>
              <GridSizeField key={level.id} size={gridSizeCm(level.board)} commit={value=>change(board=>({...board,gridSizeCm:value}))}/>
              <Tool title="Збільшити клітинку сітки на 1 см" disabled={gridSizeCm(level.board)===Number.MAX_SAFE_INTEGER}
                action={()=>change(board=>({...board,gridSizeCm:Math.min(Number.MAX_SAFE_INTEGER,gridSizeCm(board)+1)}))}><Plus/></Tool>
            </div>
            </div>
          </div>}
        </section>
        {(item?.kind==='image'||item?.kind==='text')&&<aside className="inspector"><div className="aside-title"><span><Settings2 size={14}/>Властивості</span><Tool title="Зняти вибір" action={()=>select(null)}><X/></Tool></div>
          <div className="inspect-body"><div className="type-icon">{item.kind==='image'?<FileImage/>:<Type/>}</div><small>{item.kind==='image'?'Зображення':'Підпис'}</small>{(item.kind==='image'?item.name:item.text)&&<h3>{item.kind==='image'?item.name:item.text}</h3>}
          <button onClick={()=>edit(item.id)}><Pencil/>Редагувати підпис</button><label className="width">Ширина <span>{Math.round(item.width)} px</span></label>
          <input aria-label="Ширина об’єкта" type="range" min="16" max={Math.max(1200,item.width)} value={item.width} onPointerUp={()=>{editGroup.current=null}} onPointerCancel={()=>{editGroup.current=null}} onKeyUp={()=>{editGroup.current=null}} onBlur={()=>{editGroup.current=null}} onChange={e=>{const width=Number(e.target.value);updateItem(item.id,i=>i.kind==='image'?{...i,width,height:i.height*width/i.width}:{...i,width},item.id)}}/>
          <button className="delete" onClick={remove}><Trash2/>Прибрати з дошки</button></div></aside>}
      </div>{(!material||material.content.kind==='table')&&<footer className="board-footer">{material?.content.kind==='table'?<span><Table2/>Рядків · {material.content.rows.length}</span>:
        <><span><Crosshair/>Об’єктів на дошці · {level.board.items.length}</span><span>Колесо — масштаб · F — вмістити дошку</span></>}</footer>}
    </main>}
    {dialog&&<EntryDialog dialog={dialog} close={()=>setDialog(null)} submit={submit}/>}
    {busy&&<div className="working" aria-label="Обробка"><LoaderCircle/></div>}
    {error&&<div role="alert" className="toast"><CircleAlert/><span>{error}</span><Tool title="Закрити повідомлення" action={()=>setError('')}><X/></Tool></div>}
  </>
}
createRoot(document.getElementById('root')!).render(<App/>)
