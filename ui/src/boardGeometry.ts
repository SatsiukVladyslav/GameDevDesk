import Konva from 'konva'
import type { Board, Edge, End, Item, Note, Point, Side } from './model'

export const isEdge = (item:Item):item is Edge => item.kind === 'line' || item.kind === 'arrow'
export const textStyle = {fontFamily:'Segoe UI', fontSize:22, lineHeight:1.25, padding:8}
const heights = new WeakMap<Note,number>()
export function bounds(item:Item) {
  if (isEdge(item) || item.kind === 'ink') return null
  let height
  if (item.kind === 'text') {
    height = heights.get(item)
    if (height === undefined) {
      const text = new Konva.Text({...textStyle,width:item.width,text:item.text})
      height = Math.max(item.height ?? 0,text.height())
      heights.set(item,height)
      text.destroy()
    }
  } else height = item.height
  return {x:item.x,y:item.y,width:item.width,height}
}
export function ports(item:Item):End[] {
  const b=bounds(item)
  if (!b) return []
  const make=(side:Side, x:number, y:number):End=>({x:b.x+b.width*x,y:b.y+b.height*y,anchor:{id:item.id,side}})
  return [make('left',0,.5),make('top',.5,0),make('right',1,.5),make('bottom',.5,1)]
}
export function resolve(end:End, items:Item[]):Point {
  const owner=end.anchor && items.find(i=>i.id===end.anchor!.id)
  return owner && ports(owner).find(p=>p.anchor!.side===end.anchor!.side) || end
}
export function nearby(at:Point,items:Item[],scale:number) {
  const radius=14/scale
  let best=radius, snapped:End=at, owner:Item|undefined
  for(let i=items.length-1;i>=0;i--) {
    const item=items[i], b=bounds(item)
    if(!b || at.x<b.x-radius || at.x>b.x+b.width+radius || at.y<b.y-radius || at.y>b.y+b.height+radius)continue
    owner??=item
    for(const port of ports(item)){
      const d=Math.hypot(at.x-port.x,at.y-port.y)
      if(d<best){best=d;snapped=port;owner=item}
    }
  }
  return {point:snapped,owner}
}
export function moveSelection(items:Item[], ids:ReadonlySet<string>, by:Point):Item[] {
  if (!by.x && !by.y) return items

  function translateEnd(end:End):End {
    const point = resolve(end, items)
    if (ids.size > 1 && end.anchor) {
      if (!ids.has(end.anchor.id)) return end
      return {...end, x:point.x+by.x, y:point.y+by.y}
    }
    return {x:point.x+by.x, y:point.y+by.y}
  }

  return items.map(item=>{
    if (!ids.has(item.id)) return item
    if (!isEdge(item)) return {...item, x:item.x+by.x, y:item.y+by.y}

    const start = translateEnd(item.start)
    const end = translateEnd(item.end)
    if (start === item.start && end === item.end) return item
    return {...item,start,end}
  })
}

export function withoutItem(board:Board,id:string):Board {
  function detach(end:End):End {
    if(end.anchor?.id!==id)return end
    const {x,y}=resolve(end,board.items)
    return {x,y}
  }
  return {...board,items:board.items.filter(i=>i.id!==id).map(i=>
    isEdge(i)?{...i,start:detach(i.start),end:detach(i.end)}:i)}
}
