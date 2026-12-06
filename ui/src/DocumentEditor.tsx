import { useLayoutEffect, useRef, useState } from 'react'
import { Baseline, Bold, Highlighter, Italic, Minus, Plus, Underline } from 'lucide-react'
import { baseKeymap, chainCommands, createParagraphNear, toggleMark } from 'prosemirror-commands'
import { history, redo, undo } from 'prosemirror-history'
import { keymap } from 'prosemirror-keymap'
import { liftListItem, splitListItem } from 'prosemirror-schema-list'
import { Fragment } from 'prosemirror-model'
import { EditorState } from 'prosemirror-state'
import { EditorView } from 'prosemirror-view'
import 'prosemirror-view/style/prosemirror.css'
import { fontSize, highlightColor, pageSchema } from './documentPage'
import type { DocumentContent, TableMaterial } from './material'

type Props = {
  content: DocumentContent
  media: string
  tables: TableMaterial[]
  change(next: DocumentContent): void
  openRow(table: string, row: string): void
}

const markTools = [
  ['strong', 'Жирний (Ctrl+B)', Bold], ['em', 'Курсив (Ctrl+I)', Italic],
  ['underline', 'Підкреслення (Ctrl+U)', Underline], ['highlight', 'Виділити маркером', Highlighter]
] as const

function formatting(state: EditorState) {
  const {from, to, empty, $from} = state.selection
  const marks = empty ? state.storedMarks ?? $from.marks() : $from.nodeAfter?.marks ?? []
  const active = (name: string) => empty ? marks.some(mark => mark.type.name === name)
    : state.doc.rangeHasMark(from, to, state.schema.marks[name])
  return {
    active: markTools.map(([name]) => active(name)),
    size: Number(marks.find(mark => mark.type.name === 'font_size')?.attrs.value ?? 16),
    color: String(marks.find(mark => mark.type.name === 'text_color')?.attrs.value ?? '#eeeeee')
  }
}

export function DocumentEditor(props: Props) {
  const mount = useRef<HTMLDivElement>(null)
  const editor = useRef<EditorView | null>(null)
  const latest = useRef(props)
  const [format, setFormat] = useState({active: [false, false, false, false], size: 16, color: '#eeeeee'})
  const [sizeInput, setSizeInput] = useState<string | null>(null)
  useLayoutEffect(() => { latest.current = props })
  useLayoutEffect(() => {
    const { content, media, tables } = latest.current
    const schema = pageSchema(media, tables)
    const listItem = schema.nodes.list_item
    const bindings = keymap({
      'Mod-z': undo, 'Mod-Shift-z': redo, 'Mod-y': redo,
      'Mod-b': toggleMark(schema.marks.strong),
      'Mod-i': toggleMark(schema.marks.em),
      'Mod-u': toggleMark(schema.marks.underline),
      Enter: chainCommands(splitListItem(listItem), (state, dispatch) =>
        state.selection.$from.parent.content.size === 0 && liftListItem(listItem)(state, dispatch)),
      'Shift-Enter': chainCommands(createParagraphNear, (state, dispatch) => {
        if (!state.selection.$from.parent.inlineContent) return false
        dispatch?.(state.tr.replaceSelectionWith(schema.node('hard_break')).scrollIntoView())
        return true
      })
    })
    let doc = schema.nodeFromJSON(content.page)
    if (doc.lastChild?.isAtom) doc = doc.copy(doc.content.append(Fragment.from(schema.node('paragraph'))))
    const view: EditorView = new EditorView(mount.current!, {
      state: EditorState.create({doc, plugins:[history(), bindings, keymap(baseKeymap)]}),
      attributes: { role:'textbox', 'aria-label':'Текст документа', 'aria-multiline':'true' },
      handleDOMEvents: {
        click(_view, event) {
          const link = event.target instanceof Element && event.target.closest<HTMLButtonElement>('button.page-link')
          if (!link) return false
          event.preventDefault()
          latest.current.openRow(link.dataset.table!, link.dataset.row!)
          return true
        }
      },
      dispatchTransaction(tr) {
        const state = view.state.apply(tr)
        view.updateState(state)
        setFormat(formatting(state))
        if (tr.docChanged) latest.current.change({kind:'document', page:state.doc.toJSON()})
      }
    })
    editor.current = view
    setFormat(formatting(view.state))
    view.focus()
    return () => { editor.current = null; view.destroy() }
  }, [])

  function toggle(name: string) {
    const view = editor.current
    if (!view) return
    toggleMark(view.state.schema.marks[name])(view.state, view.dispatch)
    view.focus()
  }

  function apply(name: 'font_size' | 'text_color', value: number | string) {
    const view = editor.current
    if (!view) return
    const {selection: {from, to, empty}, schema, tr} = view.state
    const mark = schema.marks[name].create({value})
    if (empty) tr.addStoredMark(mark)
    else tr.removeMark(from, to, mark.type).addMark(from, to, mark)
    view.dispatch(tr)
  }

  return <div className="material-view document-view">
    <div className="document-surface" ref={mount}/>
    <div className="bottom-docks">
    <div className="tool-panel document-toolbar" role="toolbar" aria-label="Форматування документа">
      <button type="button" className="tool" title="Зменшити шрифт" aria-label="Зменшити шрифт"
        disabled={format.size <= 8} onMouseDown={e => e.preventDefault()} onClick={() => { apply('font_size', format.size - 1); editor.current?.focus() }}><Minus/></button>
      <input type="number" inputMode="numeric" min={8} max={96} aria-label="Розмір шрифту"
        value={sizeInput ?? format.size}
        onChange={e => {
          const value = e.currentTarget.value
          setSizeInput(value)
          if (fontSize(Number(value))) apply('font_size', Number(value))
        }}
        onBlur={() => setSizeInput(null)}
        onKeyDown={e => { if (e.key === 'Enter') editor.current?.focus() }}/>
      <button type="button" className="tool" title="Збільшити шрифт" aria-label="Збільшити шрифт"
        disabled={format.size >= 96} onMouseDown={e => e.preventDefault()} onClick={() => { apply('font_size', format.size + 1); editor.current?.focus() }}><Plus/></button>
      {markTools.slice(0,3).map(([name,label,Icon], index) =>
        <button key={name} type="button" className={'tool'+(format.active[index]?' active':'')} title={label}
          aria-label={label} aria-pressed={format.active[index]} onMouseDown={e => e.preventDefault()} onClick={() => toggle(name)}><Icon/></button>)}
      <label className="document-color" title="Колір тексту" style={{color:format.color}}>
        <Baseline size={19}/><input aria-label="Колір тексту" type="color" value={format.color} onChange={e => apply('text_color', e.target.value)}/>
      </label>
      <button type="button" className={'tool'+(format.active[3]?' active':'')} title={markTools[3][1]} aria-label={markTools[3][1]}
        aria-pressed={format.active[3]} style={{borderBottomColor:highlightColor}}
        onMouseDown={e => e.preventDefault()} onClick={() => toggle('highlight')}><Highlighter/></button>
    </div>
    </div>
  </div>
}
