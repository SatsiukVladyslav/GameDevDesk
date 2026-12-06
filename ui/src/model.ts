import type { Material } from './material'

export type View = { x: number; y: number; scale: number }
type Base = { id: string; x: number; y: number; width: number }
export type Photo = Base & { kind: 'image'; localImage?: HTMLImageElement; key: string; name: string; height: number }
export type Note = Base & { kind: 'text'; text: string; height?:number }
export type Point = { x:number; y:number }
export type Side = 'left' | 'top' | 'right' | 'bottom'
export type End = Point & { anchor?: { id:string; side:Side } }
export type Shape = Base & { kind:'rect'|'circle'; height:number }
export type Ink = Point & { id:string; kind:'ink'; points:number[] }
export type Edge = { id:string; kind:'line'|'arrow'; start:End; end:End }
export type Item = Photo | Note | Shape | Ink | Edge
export type BoardTool = 'select'|'pan'|'line'|'arrow'|'ink'|'text'|'rect'|'circle'
export type Board = { hidden?: boolean; grid?: boolean; gridSizeCm?: number; view: View; items: Item[] }
export const gridSizeCm = (board: Board) => board.gridSizeCm ?? 1
export type Level = { id: string; name: string; board: Board; boardPosition: number }
export type Project = { title: string; file: string; media: string; levels: Level[]; materials: Material[] }
export type Recent = { Title: string; File: string }
export type ImportResult = { entries: { key: string; name: string; width: number; height: number }[]; errors: string[] }
export const blank = (): Board => ({ view: { x: 80, y: 80, scale: 1 }, items: [] })

type Bridge = {
  postMessage(message: unknown): void
  postMessageWithAdditionalObjects(message: unknown, files: File[]): void
  addEventListener(event: 'message', fn: (event: MessageEvent) => void): void
}
declare global { interface Window { chrome: { webview: Bridge } } }
const pending = new Map<number, { resolve(value: unknown): void; reject(reason: Error): void }>()
let sequence = 0
window.chrome.webview.addEventListener('message', ({ data }) => {
  if (data.event === 'closing') { window.dispatchEvent(new Event('desk-close')); return }
  const job = pending.get(data.id)
  if (!job) return
  pending.delete(data.id)
  if (data.error) job.reject(new Error(data.error))
  else job.resolve(data.result)
})
export function call<T>(action: string, data: object = {}, files?: File[]): Promise<T> {
  const id = ++sequence
  return new Promise<T>((resolve, reject) => {
    pending.set(id, { resolve: value => resolve(value as T), reject })
    try {
      const msg = { id, action, data }
      if (files) window.chrome.webview.postMessageWithAdditionalObjects(msg, files)
      else window.chrome.webview.postMessage(msg)
    } catch (error) { pending.delete(id); reject(error) }
  })
}
