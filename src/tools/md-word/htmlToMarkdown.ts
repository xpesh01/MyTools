/**
 * HTML из Word (mammoth отдаёт простую семантическую разметку) → Markdown.
 * Ссылки, заголовки, списки и таблицы сохраняем; картинки считаем и выбрасываем,
 * чтобы в тексте не оказалось гигантских data URL.
 */

const ELEMENT_NODE = 1
const TEXT_NODE = 3

const HEADINGS = new Set(['h1', 'h2', 'h3', 'h4', 'h5', 'h6'])

const INLINE = new Set([
  'a', 'abbr', 'b', 'bdi', 'bdo', 'big', 'cite', 'code', 'data', 'del', 'dfn', 'em', 'font', 'i',
  'ins', 'kbd', 'label', 'mark', 'q', 's', 'samp', 'small', 'span', 'strike', 'strong', 'sub',
  'sup', 'time', 'tt', 'u', 'var', 'wbr',
])

interface Context {
  images: number
}

export function htmlToMarkdown(html: string): { markdown: string; images: number } {
  const page = new DOMParser().parseFromString(html, 'text/html')
  const ctx: Context = { images: 0 }
  const markdown = join(blocksOf(page.body, ctx))

  return { markdown, images: ctx.images }
}

function blocksOf(parent: Element, ctx: Context): string[] {
  const blocks: string[] = []
  let buffer = ''

  function flush() {
    const text = tidy(buffer)
    if (text) blocks.push(text)
    buffer = ''
  }

  for (const node of parent.childNodes) {
    if (node.nodeType === TEXT_NODE) {
      buffer += node.nodeValue ?? ''
      continue
    }
    if (node.nodeType !== ELEMENT_NODE) continue

    const element = node as Element
    const tag = element.tagName.toLowerCase()

    if (tag === 'img' || tag === 'picture') {
      ctx.images += 1
      continue
    }
    if (tag === 'br' || INLINE.has(tag)) {
      buffer += inlineElement(element, ctx)
      continue
    }

    flush()

    if (HEADINGS.has(tag)) {
      const text = tidy(inlineOf(element, ctx)).replaceAll('\n', ' ')
      if (text) blocks.push(`${'#'.repeat(Number(tag[1]))} ${text}`)
      continue
    }

    switch (tag) {
      case 'hr':
        blocks.push('---')
        break

      case 'pre': {
        const code = codeBlock(element)
        if (code) blocks.push(code)
        break
      }

      case 'ul':
      case 'ol': {
        const list = listBlock(element, tag === 'ol', ctx)
        if (list) blocks.push(list)
        break
      }

      case 'table':
        blocks.push(...tableBlocks(element, ctx))
        break

      case 'blockquote': {
        const quote = join(blocksOf(element, ctx))
        if (quote) blocks.push(quote.split('\n').map((line) => `> ${line}`.trimEnd()).join('\n'))
        break
      }

      default:
        blocks.push(...blocksOf(element, ctx))
    }
  }

  flush()
  return blocks
}

function inlineOf(parent: Element, ctx: Context): string {
  let out = ''

  for (const node of parent.childNodes) {
    if (node.nodeType === TEXT_NODE) out += node.nodeValue ?? ''
    else if (node.nodeType === ELEMENT_NODE) out += inlineElement(node as Element, ctx)
  }

  return out
}

function inlineElement(element: Element, ctx: Context): string {
  const tag = element.tagName.toLowerCase()

  if (tag === 'img' || tag === 'picture') {
    ctx.images += 1
    return ''
  }
  if (tag === 'br') return '\n'

  const inner = inlineOf(element, ctx)
  if (!inner.trim()) return inner

  switch (tag) {
    case 'strong':
    case 'b':
      return emphasis(inner, '**')

    case 'em':
    case 'i':
      return emphasis(inner, '*')

    case 'del':
    case 's':
    case 'strike':
      return emphasis(inner, '~~')

    case 'code':
    case 'kbd':
    case 'samp':
      return emphasis(inner.replaceAll('\n', ' '), '`')

    case 'a': {
      const href = element.getAttribute('href')?.trim()
      if (!href || href.startsWith('#')) return inner
      const text = inner.replaceAll('\n', ' ').replaceAll(']', '\\]')
      return `[${text}](${href})`
    }

    default:
      return inner
  }
}

function emphasis(inner: string, mark: string) {
  const [, before, core, after] = /^(\s*)([\s\S]*?)(\s*)$/.exec(inner) ?? []
  if (!core) return inner

  return `${before}${mark}${core}${mark}${after}`
}

function listBlock(list: Element, ordered: boolean, ctx: Context) {
  const lines: string[] = []
  let number = 1

  for (const item of [...list.children].filter((child) => child.tagName.toLowerCase() === 'li')) {
    const content = blocksOf(item, ctx).join('\n').trim()
    if (!content) continue

    const marker = ordered ? `${number++}. ` : '- '
    const [first, ...rest] = content.split('\n')
    lines.push(marker + first, ...rest.map((line) => ' '.repeat(marker.length) + line))
  }

  return lines.join('\n')
}

function codeBlock(pre: Element) {
  const code = pre.textContent?.replace(/\s+$/, '') ?? ''
  if (!code.trim()) return ''

  const classes = `${pre.getAttribute('class') ?? ''} ${pre.querySelector('code')?.getAttribute('class') ?? ''}`
  const language = /(?:language|lang|highlight)-([\w+#.-]+)/i.exec(classes)?.[1] ?? ''
  const fence = code.includes('```') ? '~~~' : '```'

  return `${fence}${language}\n${code}\n${fence}`
}

function tableBlocks(table: Element, ctx: Context): string[] {
  const rows = [
    ...table.querySelectorAll(':scope > tr, :scope > thead > tr, :scope > tbody > tr, :scope > tfoot > tr'),
  ]
  const grid = rows
    .map((row) =>
      [...row.querySelectorAll(':scope > th, :scope > td')].flatMap((cell) => {
        const text = tidy(inlineOf(cell, ctx)).replaceAll('\n', ' ').replaceAll('|', '\\|')
        const span = Math.min(Math.max(Number(cell.getAttribute('colspan')) || 1, 1), 20)
        return [text, ...Array.from({ length: span - 1 }, () => '')]
      }),
    )
    .filter((cells) => cells.some(Boolean))

  const width = Math.max(0, ...grid.map((cells) => cells.length))
  const columns = [...Array(width).keys()].filter((index) => grid.some((cells) => cells[index]))
  if (columns.length < 2 || grid.length < 1) return blocksOf(table, ctx)

  const lines = grid.map((cells) => `| ${columns.map((index) => cells[index] ?? '').join(' | ')} |`)
  lines.splice(1, 0, `| ${columns.map(() => '---').join(' | ')} |`)

  return [lines.join('\n')]
}

function tidy(text: string) {
  return text
    .replace(/[^\S\n]+/g, ' ')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .join('\n')
}

function join(blocks: string[]) {
  const out: string[] = []

  for (const block of blocks) {
    const text = block.trim()
    if (!text || text === out.at(-1)) continue
    out.push(text)
  }

  return out.join('\n\n').replace(/\n{3,}/g, '\n\n')
}
