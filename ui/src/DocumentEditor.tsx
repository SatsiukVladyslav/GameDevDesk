import { useLayoutEffect, useRef } from 'react'
import { baseKeymap, chainCommands, createParagraphNear } from 'prosemirror-commands'
import { history, redo, undo } from 'prosemirror-history'
import { keymap } from 'prosemirror-keymap'
import { liftListItem, splitListItem } from 'prosemirror-schema-list'
import { EditorState } from 'prosemirror-state'
import { EditorView } from 'prosemirror-view'
import 'prosemirror-view/style/prosemirror.css'
import { pageSchema, readPage, savePage } from './documentPage'
import type { DocumentContent, TableMaterial } from './material'

type Props = {
  content: DocumentContent
  media: string
  tables: TableMaterial[]
  change(next: DocumentContent): void
  openRow(table: string, row: string): void
}

export function DocumentEditor(props: Props) {
  const mount = useRef<HTMLDivElement>(null)
  const latest = useRef(props)
  useLayoutEffect(() => { latest.current = props })
  useLayoutEffect(() => {
    const { content, media, tables } = latest.current
    const schema = pageSchema(media, tables)
    const listItem = schema.nodes.list_item
    const bindings = keymap({
      'Mod-z': undo, 'Mod-Shift-z': redo, 'Mod-y': redo,
      Enter: chainCommands(splitListItem(listItem), (state, dispatch) =>
        state.selection.$from.parent.content.size === 0 && liftListItem(listItem)(state, dispatch)),
      'Shift-Enter': chainCommands(createParagraphNear, (state, dispatch) => {
        if (!state.selection.$from.parent.inlineContent) return false
        dispatch?.(state.tr.replaceSelectionWith(schema.node('hard_break')).scrollIntoView())
        return true
      })
    })
    const view: EditorView = new EditorView(mount.current!, {
      state: EditorState.create({doc:readPage(schema, content), plugins:[history(), bindings, keymap(baseKeymap)]}),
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
        if (tr.docChanged) latest.current.change(savePage(state.doc))
      }
    })
    view.focus()
    return () => view.destroy()
  }, [])
  return <div className="document-surface" ref={mount}/>
}
