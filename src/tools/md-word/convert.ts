import { htmlToMarkdown } from './htmlToMarkdown.ts'

export const MAX_FILE_SIZE = 25 * 1024 * 1024

export const MARKDOWN_ACCEPT = '.md,.markdown,.txt,text/markdown,text/plain'
export const DOCX_ACCEPT = '.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document'

export interface MarkdownStats {
  chars: number
  words: number
  headings: number
  tables: number
}

export interface DocxMarkdown {
  markdown: string
  images: number
}

type MammothLike = {
  convertToHtml: (
    input: { arrayBuffer: ArrayBuffer },
    options?: { convertImage?: unknown; styleMap?: string[] },
  ) => Promise<{ value: string; messages: { type: string; message: string }[] }>
  images?: {
    imgElement: (convert: (image: unknown) => Promise<{ src: string }>) => unknown
  }
}

/** Markdown → .docx. Картинки по ссылкам пропускаем: в браузере они почти всегда упираются в CORS. */
export async function markdownToDocx(markdown: string, title: string): Promise<Blob> {
  const { markdownDocx, Packer } = await import('markdown-docx')

  const doc = await markdownDocx(markdown, {
    ignoreImage: true,
    gfm: true,
    math: { engine: 'builtin' },
    document: {
      title,
      creator: 'MyTools',
      description: 'Converted from Markdown',
    },
    theme: {
      bodyFont: 'Calibri',
      headingFont: 'Calibri',
      codeFont: 'Consolas',
      collapseEmptyLines: true,
    },
  })

  return Packer.toBlob(doc)
}

/** .docx → Markdown. Mammoth даёт HTML, дальше — своя выжимка без data URL картинок. */
export async function docxToMarkdown(buffer: ArrayBuffer): Promise<DocxMarkdown> {
  if (!isZip(buffer)) {
    throw new Error(
      'Это не похоже на .docx. Откройте файл в Word и сохраните как «Документ Word (*.docx)».',
    )
  }

  const module = await import('mammoth/mammoth.browser')
  const mammoth = asMammoth(module)

  const result = await mammoth.convertToHtml(
    { arrayBuffer: buffer },
    {
      convertImage: mammoth.images?.imgElement(async () => ({ src: '' })),
      // Стили, которые пишет markdown-docx, и типичные стили Word/Google Docs.
      styleMap: [
        "p[style-id='MdBlockquote'] => blockquote:fresh",
        "p[style-name='MdBlockquote'] => blockquote:fresh",
        "p[style-name='Quote'] => blockquote:fresh",
        "p[style-name='Intense Quote'] => blockquote:fresh",
        "p[style-id='MdCode'] => pre:fresh",
        "p[style-name='MdCode'] => pre:fresh",
        "p[style-name='Code'] => pre:fresh",
        "p[style-name='Source Code'] => pre:fresh",
        "p[style-name='HTML Code'] => pre:fresh",
        "p[style-name='Title'] => h1:fresh",
        "r[style-id='MdCodespan'] => code",
        "r[style-name='MdCodespan'] => code",
      ],
    },
  )

  const converted = htmlToMarkdown(result.value)

  return converted
}

export function markdownStats(markdown: string): MarkdownStats {
  return {
    chars: [...markdown].length,
    words: markdown.split(/\s+/).filter(Boolean).length,
    headings: (markdown.match(/^#{1,6} /gm) ?? []).length,
    tables: (markdown.match(/^\|(?:[:\- ]+\|)+$/gm) ?? []).length,
  }
}

export function titleFromMarkdown(markdown: string) {
  const heading = /^#{1,6}\s+(.+)$/m.exec(markdown)?.[1]?.trim()
  return heading || 'document'
}

export function fileNameWithExt(name: string, ext: string) {
  const forbidden = '<>:"/\\|?*'
  const stem = [...name.replace(/\.[^.]+$/, '')]
    .map((char) => {
      const code = char.codePointAt(0) ?? 0
      return code < 32 || forbidden.includes(char) ? '-' : char
    })
    .join('')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80)

  return `${stem || 'document'}.${ext}`
}

export function isOldWordDoc(file: File) {
  return /\.doc$/i.test(file.name) && !/\.docx$/i.test(file.name)
}

export function downloadBlob(blob: Blob, filename: string) {
  const href = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = href
  link.download = filename
  link.click()
  URL.revokeObjectURL(href)
}

function isZip(buffer: ArrayBuffer) {
  const bytes = new Uint8Array(buffer)
  return bytes[0] === 0x50 && bytes[1] === 0x4b
}

function asMammoth(module: unknown): MammothLike {
  const candidates: unknown[] = [module]

  if (module && typeof module === 'object') {
    const record = module as Record<string, unknown>
    candidates.push(record.default)
    for (const value of Object.values(record)) candidates.push(value)
  }

  for (const candidate of candidates) {
    if (
      candidate &&
      typeof candidate === 'object' &&
      typeof (candidate as MammothLike).convertToHtml === 'function'
    ) {
      return candidate as MammothLike
    }
  }

  throw new Error('Не удалось загрузить разбор Word.')
}
