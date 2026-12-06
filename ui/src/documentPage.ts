import { Schema, type MarkSpec } from 'prosemirror-model'
import { rowLabel, type TableMaterial } from './material'

const identity = { id: { default: null } }
const color = (value: unknown) => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)
export const fontSize = (value: unknown) => typeof value === 'number' && Number.isInteger(value) && value >= 8 && value <= 96
export const highlightColor = '#ffe16a'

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
  }, marks: {
    strong: {parseDOM:[{tag:'strong'}, {tag:'b'}, {style:'font-weight=bold'}], toDOM:() => ['strong', 0]},
    em: {parseDOM:[{tag:'em'}, {tag:'i'}, {style:'font-style=italic'}], toDOM:() => ['em', 0]},
    underline: {parseDOM:[{tag:'u'}, {style:'text-decoration=underline'}], toDOM:() => ['u', 0]},
    font_size: {
      attrs: {value:{}},
      parseDOM: [{style:'font-size', getAttrs: value => {
        const size = /^\d+px$/.test(value) ? Number.parseInt(value) : NaN
        return fontSize(size) ? {value:size} : false
      }}],
      toDOM: mark => ['span', {style: fontSize(mark.attrs.value) ? 'font-size:'+mark.attrs.value+'px' : ''}, 0]
    },
    highlight: {parseDOM:[{tag:'mark'}], toDOM:() => ['mark', {style:'background-color:'+highlightColor}, 0]},
    text_color: {
      attrs: {value:{}},
      parseDOM: [{style:'color', getAttrs: value => {
        const rgb = /^rgb\(\s*(\d+),\s*(\d+),\s*(\d+)\s*\)$/.exec(value)
        const hex = rgb && rgb.slice(1).every(channel => Number(channel) <= 255)
          ? '#'+rgb.slice(1).map(channel => Number(channel).toString(16).padStart(2, '0')).join('')
          : value
        return color(hex) ? {value:hex} : false
      }}],
      toDOM: mark => ['span', {style: color(mark.attrs.value) ? 'color:'+mark.attrs.value : ''}, 0]
    }
  } satisfies Record<string, MarkSpec> })
}
