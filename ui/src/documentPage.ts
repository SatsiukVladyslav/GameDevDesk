import { Schema, type Node as PageNode } from 'prosemirror-model'
import { rowLabel, type Block, type DocumentContent, type TableMaterial } from './material'

const identity = { id: { default: null } }

export function pageSchema(media: string, tables: TableMaterial[]) {
  return new Schema({ nodes: {
    doc: { content: 'block+' },
    paragraph: { group: 'block', content: 'inline*', attrs: identity,
      parseDOM: [{tag:'p'}], toDOM: () => ['p', 0] },
    heading: { group: 'block', content: 'inline*', attrs: identity,
      parseDOM: [{tag:'h2'}], toDOM: () => ['h2', 0] },
    list: { group: 'block', content: 'list_item+', attrs: identity,
      parseDOM: [{tag:'ul'}], toDOM: () => ['ul', 0] },
    list_item: { content: 'paragraph', parseDOM: [{tag:'li'}], toDOM: () => ['li', 0] },
    text: { group: 'inline' },
    hard_break: { group: 'inline', inline: true, selectable: false,
      parseDOM: [{tag:'br'}], toDOM: () => ['br'] },
    image: { group:'block', atom:true, attrs: { ...identity, key:{}, caption:{} },
      toDOM(node) {
        const { key, caption } = node.attrs
        return ['figure', {contenteditable:'false'},
          ['img', {src:media + encodeURIComponent(key) + '.png', alt:caption}],
          ['figcaption', String(caption)]]
      } },
    link: { group:'block', atom:true, attrs:{ ...identity, tableId:{}, rowId:{} },
      toDOM(node) {
        const table = tables.find(t => t.id === node.attrs.tableId)
        const index = table?.content.rows.findIndex(r => r.id === node.attrs.rowId) ?? -1
        if (!table || index < 0) return ['p', {contenteditable:'false', class:'missing-link'}, 'Пов’язаний рядок недоступний']
        return ['button', {type:'button', contenteditable:'false', class:'page-link',
          'data-table':table.id, 'data-row':node.attrs.rowId},
          table.name + ' / ' + rowLabel(table.content.rows[index], index)]
      } }
  } })
}

export function readPage(schema: Schema, content: DocumentContent) {
  function inline(text: string) {
    const nodes: PageNode[] = []
    text.split('\n').forEach((line, index) => {
      if (index) nodes.push(schema.node('hard_break'))
      if (line) nodes.push(schema.text(line))
    })
    return nodes
  }
  const nodes = content.blocks.map(block => {
    const attrs = { id:block.id }
    if (block.kind === 'image' || block.kind === 'link') return schema.node(block.kind, block)
    if (block.kind === 'list') return schema.node('list', attrs, block.text.split('\n').map(line =>
      schema.node('list_item', null, schema.node('paragraph', null, inline(line)))))
    return schema.node(block.kind, attrs, inline(block.text))
  })
  // A trailing paragraph gives the caret a home after an image or a row link.
  if (!nodes.length || nodes[nodes.length-1].isAtom) nodes.push(schema.node('paragraph'))
  return schema.node('doc', null, nodes)
}

export function savePage(doc: PageNode): DocumentContent {
  const blocks: Block[] = []
  const used = new Set<string>()
  doc.forEach(node => {
    let id = node.attrs.id
    if (!id || used.has(id)) id = crypto.randomUUID()
    used.add(id)
    switch (node.type.name) {
      case 'image': blocks.push({id, kind:'image', key:node.attrs.key, caption:node.attrs.caption}); break
      case 'link': blocks.push({id, kind:'link', tableId:node.attrs.tableId, rowId:node.attrs.rowId}); break
      case 'list': {
        const lines: string[] = []
        node.forEach(item => lines.push(item.textBetween(0, item.content.size, '\n', '\n')))
        blocks.push({id, kind:'list', text:lines.join('\n')})
        break
      }
      case 'heading':
      case 'paragraph':
        blocks.push({id, kind:node.type.name, text:node.textBetween(0, node.content.size, '', '\n')})
        break
    }
  })
  return {kind:'document', blocks}
}
