import { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { Arrow, Circle, Line, Group, Image as CanvasImage, Layer, Rect, Stage, Text } from 'react-konva'
import Konva from 'konva'
import { bounds, isEdge, moveSelection, nearby, ports, resolve, textStyle } from './boardGeometry'
import type { Board, BoardTool, Item, Note, Photo, View } from './model'

export type Point = { x: number; y: number }
export type CanvasTools = { zoom: (factor: number) => void; fit: () => void; center: () => Point; cancelGesture():void; finishText():void }
type Props = { board: Board; media: string; selected: string | null; selection:ReadonlySet<string>; selectMany(ids:string[]):void; pointerPan(active:boolean):void; tool: BoardTool;
  select(id: string | null): void; commit(item:Item,create?:boolean):void; move(ids:ReadonlySet<string>, by:Point):void; usePointer():void; discard(id:string):void; view(view: View): void;
  edit(id: string): void; drop(files: File[], position: Point): void }

type Gesture = { id:number; origin:Point; screen:Point; startView:View; initial?:Item;
  mode:'draw'|'move'|'pan'|'endpoint'|'marquee'; middle?:boolean; rectangle?:{x:number;y:number;width:number;height:number}; tip?:'start'|'end'; value?:Item; moved:boolean; ids?:ReadonlySet<string>; offset?:Point; toggle?:boolean }
type TextEdit = { item:Note; create:boolean }
type MovePreview = { ids:ReadonlySet<string>; offset:Point }

function Reference({ item, media }: { item: Photo; media: string }) {
  const [image, setImage] = useState<HTMLImageElement | undefined>(item.localImage)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (item.localImage) { setImage(item.localImage); return }
    const img = new window.Image()
    setFailed(false)
    img.onload = () => setImage(img)
    img.onerror = () => setFailed(true)
    img.src = media + item.key + '.png'
    return () => { img.onload = null; img.onerror = null }
  }, [item.key, item.localImage, media])
  return <>
    <Rect width={item.width} height={item.height} fill="#303030" cornerRadius={3}/>
    {image ? <CanvasImage image={image} width={item.width} height={item.height}/> :
      <Text text={failed ? 'Файл перегляду недоступний' : 'Завантаження…'} width={item.width} padding={8} fill="#ddd"/>}
    {item.name && <Text text={item.name} y={item.height+7} width={item.width} wrap="none" ellipsis fontSize={13} fill="#c6c6c6" fontFamily="Segoe UI"/>}
  </>
}

export const Canvas = forwardRef<CanvasTools, Props>(function Canvas(props, ref) {
  const host = useRef<HTMLDivElement>(null)
  const stage = useRef<Konva.Stage>(null)
  const [size, setSize] = useState({ width: 1, height: 1 })
  const [over, setOver] = useState(false)
  const [draft,setDraft]=useState<Item|null>(null)
  const [panPreview,setPanPreview]=useState<View|null>(null)
  const [pointer,setPointer]=useState<Point|null>(null)
  const [editing,setEditing]=useState<TextEdit|null>(null)
  const editingRef=useRef<TextEdit|null>(null)
  const [movement,setMovement]=useState<MovePreview|null>(null)
  const [marquee,setMarquee]=useState<Gesture["rectangle"]>()
  const gesture=useRef<Gesture|null>(null)
  const { board } = props
  const view = panPreview ?? board.view
  const gridStep = 32 * view.scale
  const gridGap = gridStep < 14 ? gridStep * 2 ** Math.ceil(Math.log2(14 / gridStep))
    : gridStep > 96 ? gridStep / 2 ** Math.ceil(Math.log2(gridStep / 96)) : gridStep
  function setTextEdit(next:TextEdit|null){
    editingRef.current=next
    setEditing(next)
  }
  useLayoutEffect(() => {
    const element = host.current!
    const resize = () => setSize({ width: element.clientWidth, height: element.clientHeight })
    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  const world = (point: Point) => ({ x: (point.x-view.x)/view.scale, y: (point.y-view.y)/view.scale })
  const center = { x: size.width/2, y: size.height/2 }
  function zoom(factor: number, pivot: Point) {
    const scale = Math.max(0.08, Math.min(8, view.scale*factor))
    const point = world(pivot)
    props.view({ scale, x: pivot.x-point.x*scale, y: pivot.y-point.y*scale })
  }
  useImperativeHandle(ref, () => ({
    cancelGesture:reset, finishText, center: () => world(center), zoom: factor => zoom(factor, center),
    fit() {
      const children = stage.current?.find('.board-item') ?? []
      if (!children.length) { props.view({ x: 80, y: 80, scale: 1 }); return }
      const bounds = children.map(node => node.getClientRect({ relativeTo: stage.current! }))
      const left = Math.min(...bounds.map(b => b.x)), top = Math.min(...bounds.map(b => b.y))
      const width = Math.max(...bounds.map(b => b.x+b.width))-left
      const height = Math.max(...bounds.map(b => b.y+b.height))-top
      const scale = Math.max(0.08, Math.min(2, (size.width-90)/Math.max(1,width), (size.height-110)/Math.max(1,height)))
      props.view({ scale, x: center.x-(left+width/2)*scale, y: center.y-(top+height/2)*scale })
    }
  }))

  let items = movement ? moveSelection(board.items,movement.ids,movement.offset) : board.items
  const previewItem = draft ?? editing?.item
  if(previewItem)items=items.some(i=>i.id===previewItem.id)
    ? items.map(i=>i.id===previewItem.id?previewItem:i) : [...items,previewItem]
  const drawOrder = movement
    ? [...items.filter(item => !movement.ids.has(item.id)), ...items.filter(item => movement.ids.has(item.id))]
    : items
  const edited=editing?.item
  const selected=items.find(i=>i.id===props.selected)
  const linking=props.tool==='line'||props.tool==='arrow'||gesture.current?.mode==='endpoint'
  const hint=linking && pointer ? nearby(pointer,items,view.scale) : null

  function inRectangle(rectangle:NonNullable<Gesture["rectangle"]>){
    const scene=stage.current!
    return scene.find('.board-item').filter(node=>Konva.Util.haveIntersection(rectangle,node.getClientRect({relativeTo:scene}))).map(node=>node.id())
  }

  function reset(){
    const active=gesture.current
    gesture.current=null
    if(active && host.current?.hasPointerCapture(active.id))host.current.releasePointerCapture(active.id)
    if(active?.middle)props.pointerPan(false)
    setMarquee(undefined)
    setMovement(null)
    setDraft(null);setPanPreview(null);setPointer(null)
  }
  useEffect(()=>{
    window.addEventListener('blur',reset)
    return ()=>window.removeEventListener('blur',reset)
  },[props.pointerPan])
  function locate(event:MouseEvent) {
    const scene=stage.current!
    scene.setPointersPositions(event)
    const screen=scene.getPointerPosition()!
    const node=scene.getIntersection(screen)
    const group=node?.findAncestor('.board-item',true)
    return {screen, point:scene.getRelativePointerPosition()!, item:board.items.find(i=>i.id===group?.id()), tip:node?.getAttr('tip') as 'start'|'end'|undefined}
  }
  function down(e:ReactPointerEvent<HTMLDivElement>){
    if(!e.isPrimary || (e.button!==0 && e.button!==1) || gesture.current || (e.button===0 && e.target instanceof HTMLTextAreaElement))return
    if(e.button===0 && editingRef.current){
      e.preventDefault()
      finishText()
      return
    }
    if(e.button===0)host.current?.focus({preventScroll:true})
    const {point,screen,item,tip}=locate(e.nativeEvent)
    const g:Gesture={id:e.pointerId,origin:point,screen,startView:view,mode:'draw',moved:false}
    if(e.button===1){
      g.mode='pan';g.middle=true;props.pointerPan(true)
    }else if(props.tool==='pan')g.mode='pan'
    else if(props.tool==='select'&&!item&&!tip){g.mode='marquee'}
    else if(props.tool==='select'){
      const target=tip?selected:item
      if(!target)return
      g.initial=target;g.mode=tip?'endpoint':'move';g.tip=tip
      if(!tip){
        g.ids=props.selection.has(target.id)?props.selection:new Set([target.id])
        g.toggle=e.shiftKey
      }
    } else {
      const id=crypto.randomUUID(), p={x:point.x,y:point.y}
      switch(props.tool){
        case 'line':case 'arrow':
          g.initial={id,kind:props.tool,start:nearby(p,board.items,view.scale).point,end:p};break
        case 'ink':g.initial={id,kind:'ink',...p,points:[0,0]};break
        case 'text':g.initial={id,kind:'text',...p,width:240,height:1,text:''};break
        default:g.initial={id,kind:props.tool,...p,width:1,height:1}
      }
    }
    gesture.current=g
    host.current!.setPointerCapture(e.pointerId)
    e.preventDefault()
  }
  function track(e:ReactPointerEvent<HTMLDivElement>){
    const g=gesture.current
    if(!g){
      if(linking && !(e.target instanceof HTMLTextAreaElement))setPointer(locate(e.nativeEvent).point)
      return
    }
    if(e.pointerId!==g.id)return
    const scene=stage.current!
    scene.setPointersPositions(e.nativeEvent)
    const screen=scene.getPointerPosition()!
    const sx=screen.x-g.screen.x, sy=screen.y-g.screen.y
    if(!g.moved && Math.hypot(sx,sy)<4)return
    g.moved=true
    if(g.mode==='pan'){
      setPanPreview({...g.startView,x:g.startView.x+sx,y:g.startView.y+sy});return
    }
    const dx=sx/g.startView.scale,dy=sy/g.startView.scale
    const p={x:g.origin.x+dx,y:g.origin.y+dy}
    if(g.mode==='marquee'){
      const rectangle={x:Math.min(g.origin.x,p.x),y:Math.min(g.origin.y,p.y),width:Math.abs(dx),height:Math.abs(dy)}
      g.rectangle=rectangle;setMarquee(rectangle)
      return
    }
    if(g.mode==='move'){
      const offset={x:dx,y:dy}
      g.offset=offset
      setMovement({ids:g.ids!,offset})
      return
    }
    const original=g.initial!
    let next:Item
    if(isEdge(original)){
      setPointer(p)
      next={...original,[g.tip??'end']:nearby(p,board.items,view.scale).point}
    }else if(original.kind==='ink'){
      const points=g.value?.kind==='ink'?g.value.points:original.points
      next={...original,points:[...points,dx,dy]}
    }else{
      const w=Math.abs(dx),h=Math.abs(dy)
      const width=original.kind==='circle'?Math.max(w,h):Math.max(w,1)
      const height=original.kind==='circle'?width:Math.max(h,1)
      next={...original,width,height,x:g.origin.x+(dx<0?-width:0),y:g.origin.y+(dy<0?-height:0)}
    }
    g.value=next;setDraft(next)
  }
  function up(e:ReactPointerEvent<HTMLDivElement>){
    const g=gesture.current
    if(!g || g.id!==e.pointerId)return
    track(e)
    if(g.mode==='pan' && g.moved){
      const screen=stage.current!.getPointerPosition()!
      props.view({...g.startView,x:g.startView.x+screen.x-g.screen.x,y:g.startView.y+screen.y-g.screen.y})
    }else if(g.mode==='marquee'){
      props.selectMany(g.rectangle?inRectangle(g.rectangle):[])
    }else if(g.mode==='move' && g.initial && g.ids){
      const id=g.initial.id
      if(g.offset){
        props.move(g.ids,g.offset)
        props.selectMany(Array.from(g.ids))
      }else if(g.toggle){
        const next=new Set(props.selection)
        if(next.has(id))next.delete(id)
        else next.add(id)
        props.selectMany(Array.from(next))
      }else if(!props.selection.has(id))props.select(id)
    }else if(g.mode==='draw'){
      const item=g.value??g.initial
      if(item?.kind==='text'){
        props.select(item.id)
        setTextEdit({item,create:true})
      }else if(g.value){
        props.commit(g.value,true)
        props.select(g.value.id)
        if(g.value.kind==='circle'||g.value.kind==='rect'||(isEdge(g.value)&&g.value.end.anchor))props.usePointer()
      }
    }else if(g.value){
      props.commit(g.value)
      props.select(g.value.id)
    }
    reset()
  }
  function finishText(){
    const edit=editingRef.current
    if(!edit)return
    setTextEdit(null)
    props.usePointer()
    if(!edit.item.text.trim()){
      if(edit.create)props.select(null)
      else props.discard(edit.item.id)
    }else if(edit.create||board.items.some(item=>item.id===edit.item.id&&item.kind==='text'&&item.text!==edit.item.text)){
      props.commit(edit.item,edit.create)
    }
  }
  const highlighted=marquee?new Set(inRectangle(marquee)):movement?.ids??props.selection
  return <div ref={host} tabIndex={-1} className={'canvas '+(gesture.current?.mode==='pan'||props.tool==='pan'?'pan ':props.tool==='select'?'':'drawing ')+(movement?'moving ':'')+(over?'drag-over ':'')+(board.grid?'board-grid':'')}
    style={board.grid?{backgroundSize:`${gridGap}px ${gridGap}px`,backgroundPosition:`${view.x % gridGap}px ${view.y % gridGap}px`}:undefined}
    onAuxClick={e=>{if(e.button===1)e.preventDefault()}}
    onPointerDown={down} onPointerMove={track} onPointerUp={up}
    onPointerCancel={reset} onLostPointerCapture={()=>{if(gesture.current)reset()}}
    onPointerLeave={()=>{if(!gesture.current)setPointer(null)}}
    onDoubleClick={e=>{
      if(props.tool!=='select'||e.target instanceof HTMLTextAreaElement)return
      const {item}=locate(e.nativeEvent)
      if(item?.kind==='text'){props.select(item.id);setTextEdit({item,create:false})}
      else if(item?.kind==='image')props.edit(item.id)
    }}
    onDragOver={e=>{e.preventDefault();e.dataTransfer.dropEffect='copy';setOver(true)}}
    onDragLeave={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node))setOver(false)}}
    onDrop={e=>{e.preventDefault();setOver(false);const files=Array.from(e.dataTransfer.files)
      if(files.length)props.drop(files,locate(e.nativeEvent).point)}}>
    <Stage ref={stage} width={size.width} height={size.height} x={view.x} y={view.y} scaleX={view.scale} scaleY={view.scale}
      onWheel={e=>{e.evt.preventDefault();if(gesture.current)return
        const pivot=stage.current!.getPointerPosition();if(pivot)zoom(Math.exp(-Math.max(-150,Math.min(150,e.evt.deltaY))*.0025),pivot)}}>
      <Layer>{drawOrder.map(item=>{
        const active=highlighted.has(item.id)
        const lifted=movement?.ids.has(item.id)??false
        const color=active?'#8cb5ff':'#c9c9c9'
        if(isEdge(item)){
          const a=resolve(item.start,items),b=resolve(item.end,items)
          const LineShape=item.kind==='arrow'?Arrow:Line
          return <Group key={item.id} id={item.id} name="board-item">
            <LineShape points={[a.x,a.y,b.x,b.y]} stroke={color} fill={color} strokeWidth={2} hitStrokeWidth={14/view.scale}
              shadowColor="#000" shadowBlur={lifted?8/view.scale:0} shadowOpacity={lifted ? 0.7 : 0}
              pointerLength={12} pointerWidth={10}/>
          </Group>
        }
        const box=bounds(item)
        return <Group key={item.id} id={item.id} name="board-item" x={item.x} y={item.y}>
          {item.kind==='image'?<Reference item={item} media={props.media}/>:
            item.kind==='text'?<><Rect width={item.width} height={box!.height} fill="transparent"/><Text {...textStyle} visible={edited?.id!==item.id} width={item.width} text={item.text} fill="#eee"/></>:
            item.kind==='ink'?<Line points={item.points} stroke={color} strokeWidth={3} hitStrokeWidth={14/view.scale} lineCap="round" lineJoin="round"/>:
            item.kind==='rect'?<Rect width={item.width} height={item.height} fill="#303030" stroke={color} strokeWidth={2}/>:
            <Circle x={item.width/2} y={item.height/2} radius={item.width/2} fill="#303030" stroke={color} strokeWidth={2}/>}
          {box && (active || (item.kind==='text' && draft?.id===item.id)) &&
            <Rect listening={false} x={-3} y={-3} width={box.width+6} height={box.height+6}
              stroke={lifted?'#8cb5ff':'#ddd'} strokeWidth={lifted?2:1} strokeScaleEnabled={false}/>}
        </Group>
      })}
      {marquee&&<Rect {...marquee} fill="#6699ee30" stroke="#8cb5ff" strokeWidth={1} strokeScaleEnabled={false} listening={false}/>}
      {hint?.owner && ports(hint.owner).map(p=><Circle key={p.anchor!.side} x={p.x} y={p.y} radius={5/view.scale}
        listening={false} fill={p.anchor!.side===hint.point.anchor?.side?'#fff':'#555'} stroke="#fff" strokeWidth={1/view.scale}/>)}
      {selected && props.tool==='select' && isEdge(selected) && (['start','end'] as const).map(tip=>{
        const p=resolve(selected[tip],items)
        return <Circle key={tip} tip={tip} x={p.x} y={p.y} radius={5/view.scale} fill="#222" stroke="#fff" strokeWidth={2/view.scale} hitStrokeWidth={10/view.scale}/>
      })}</Layer>
    </Stage>
    {editing && edited && <textarea key={edited.id} autoFocus aria-label="Текст на дошці" className="board-text-editor"
      style={{left:view.x+edited.x*view.scale,top:view.y+edited.y*view.scale,width:edited.width*view.scale,
        height:bounds(edited)!.height*view.scale,fontSize:textStyle.fontSize*view.scale,padding:textStyle.padding*view.scale}}
      value={edited.text} onChange={e=>setTextEdit({item:{...edited,text:e.target.value},create:editing.create})} onBlur={finishText}
      onKeyDown={e=>{if(!e.nativeEvent.isComposing&&(e.key==='Escape'||(e.ctrlKey&&e.key==='Enter'))){e.preventDefault();e.currentTarget.blur()}}}/>}
    {over&&<span className="drop-label">Відпусти, щоб додати на дошку</span>}
  </div>
})
