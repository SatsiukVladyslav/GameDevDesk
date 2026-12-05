export type TextBlock = { id: string; kind: 'paragraph' | 'heading' | 'list'; text: string }
export type PhotoBlock = { id: string; kind: 'image'; key: string; caption: string }
export type LinkBlock = { id: string; kind: 'link'; tableId: string; rowId: string }
export type Block = TextBlock | PhotoBlock | LinkBlock
export type DocumentContent = { kind: 'document'; blocks: Block[] }

export type GridRow = { id: string; cells: string[] }
export type TableContent = { kind: 'table'; columnCount: number; rows: GridRow[] }

export function emptyRow(columnCount: number): GridRow {
  return { id: crypto.randomUUID(), cells: Array<string>(columnCount).fill('') }
}

export type Task = { id: string; title: string; due: string; note?:string }
export type Category = { id: string; name: string; color?: string; cards: Task[] }
export type TasksContent = { kind: 'tasks'; categories: Category[] }
export type Phase = { id: string; title: string; start: string; end: string; taskIds?:string[] }
export type TimelineContent = { kind: 'timeline'; phases: Phase[]; labels?:Record<string,string> }
export type Content = DocumentContent | TableContent | TasksContent | TimelineContent
export const materialNames = { document: 'Документ', table: 'Таблиця', tasks: 'Таски', timeline: 'Таймлайн' }

export type Material = { id: string; levelId: string; name: string; content: Content }
export type TableMaterial = Material & { content: TableContent }

export function newMaterial(levelId: string, name: string, kind: Content['kind']): Material {
  const content: Content = kind === 'document'
    ? { kind, blocks: [{ id: crypto.randomUUID(), kind: 'paragraph', text: '' }] }
    : kind === 'tasks' ? { kind, categories: ['To Do','Done'].map(name => ({ id:crypto.randomUUID(), name, cards:[] })) }
    : kind === 'timeline' ? { kind, phases: [] }
    : { kind, columnCount: 2, rows: [emptyRow(2), emptyRow(2)] }
  return { id: crypto.randomUUID(), levelId, name, content }
}

export function rowLabel(row: GridRow, index: number) {
  return row.cells.find(text => text.trim()) || ('Рядок ' + (index + 1))
}

export function isTable(material: Material): material is TableMaterial {
  return material.content.kind === 'table'
}
