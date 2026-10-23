import { useMemo, useRef, useState } from 'react'
import {
  Button,
  Callout,
  CopyButton,
  Field,
  SegmentedControl,
  Stats,
  TextArea,
  Toolbar,
} from '../../components/ui.tsx'
import { cx } from '../../lib/cx.ts'
import { formatBytes } from '../../lib/format.ts'
import {
  DOCX_ACCEPT,
  MARKDOWN_ACCEPT,
  MAX_FILE_SIZE,
  docxToMarkdown,
  downloadBlob,
  fileNameWithExt,
  isOldWordDoc,
  markdownStats,
  markdownToDocx,
  titleFromMarkdown,
} from './convert.ts'
import './MdWordTool.css'

type Mode = 'to-word' | 'to-md'

export default function MdWordTool() {
  const [mode, setMode] = useState<Mode>('to-word')

  return (
    <div className="tool-body">
      <SegmentedControl<Mode>
        value={mode}
        onChange={setMode}
        label="Направление конвертации"
        options={[
          { value: 'to-word', label: 'Markdown → Word' },
          { value: 'to-md', label: 'Word → Markdown' },
        ]}
      />

      {mode === 'to-word' ? <MarkdownToWord /> : <WordToMarkdown />}
    </div>
  )
}

function MarkdownToWord() {
  const [input, setInput] = useState('')
  const [sourceName, setSourceName] = useState('')
  const [error, setError] = useState('')
  const [converting, setConverting] = useState(false)
  const [dragging, setDragging] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const stats = useMemo(() => (input.trim() ? markdownStats(input) : null), [input])

  async function loadFile(files: FileList | null) {
    const file = files?.[0]
    if (!file) return

    if (file.size > MAX_FILE_SIZE) {
      setError(`«${file.name}» весит ${formatBytes(file.size)} — это больше ${formatBytes(MAX_FILE_SIZE)}.`)
      return
    }

    try {
      const text = await file.text()
      setError('')
      setInput(text)
      setSourceName(file.name)
    } catch {
      setError('Не удалось прочитать файл.')
    }
  }

  async function download() {
    if (!input.trim() || converting) return

    setError('')
    setConverting(true)

    try {
      const title = titleFromMarkdown(input)
      const blob = await markdownToDocx(input, title)
      downloadBlob(blob, fileNameWithExt(sourceName || title, 'docx'))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Не удалось собрать Word-документ.')
    } finally {
      setConverting(false)
    }
  }

  function reset() {
    setInput('')
    setSourceName('')
    setError('')
  }

  return (
    <>
      <Field
        label="Markdown"
        action={
          <Toolbar>
            <Button variant="ghost" className="btn--compact" onClick={() => fileInputRef.current?.click()}>
              Открыть файл
            </Button>
            <Button variant="ghost" className="btn--compact" disabled={!input} onClick={reset}>
              Очистить
            </Button>
          </Toolbar>
        }
        hint="Заголовки, списки, таблицы, ссылки и блоки кода попадут в Word. Картинки по ссылкам пропускаются — браузер их всё равно не скачает с чужих сайтов."
      >
        <div
          className={cx('drop-area', dragging && 'drop-area--active')}
          onDragOver={(event) => {
            event.preventDefault()
            setDragging(true)
          }}
          onDragLeave={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false)
          }}
          onDrop={(event) => {
            event.preventDefault()
            setDragging(false)
            void loadFile(event.dataTransfer.files)
          }}
        >
          <TextArea
            className="markdown-field"
            value={input}
            onChange={(event) => setInput(event.target.value)}
            placeholder={'# Заголовок\n\nТекст, **жирный** и список:\n\n- пункт'}
          />
          {dragging && <p className="drop-area__overlay">Отпустите .md — подставим текст</p>}
        </div>
        <input
          ref={fileInputRef}
          type="file"
          accept={MARKDOWN_ACCEPT}
          hidden
          onChange={(event) => {
            void loadFile(event.target.files)
            event.target.value = ''
          }}
        />
      </Field>

      {error && <Callout tone="error">{error}</Callout>}

      {!input.trim() && <Callout>Вставьте Markdown или перетащите .md — соберём документ Word.</Callout>}

      {stats && (
        <>
          <Stats
            items={[
              { label: 'Символов', value: count(stats.chars) },
              { label: 'Слов', value: count(stats.words) },
              { label: 'Заголовков', value: stats.headings },
              { label: 'Таблиц', value: stats.tables },
              ...(sourceName ? [{ label: 'Файл', value: sourceName }] : []),
            ]}
          />

          <Toolbar>
            <Button variant="primary" disabled={converting} onClick={() => void download()}>
              {converting ? 'Собираем…' : 'Скачать .docx'}
            </Button>
          </Toolbar>
        </>
      )}
    </>
  )
}

function WordToMarkdown() {
  const [result, setResult] = useState<{
    markdown: string
    images: number
    name: string
    size: number
  } | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [dragging, setDragging] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const stats = useMemo(
    () => (result?.markdown.trim() ? markdownStats(result.markdown) : null),
    [result],
  )

  async function loadFile(files: FileList | null) {
    const file = files?.[0]
    if (!file) return

    if (isOldWordDoc(file)) {
      setResult(null)
      setError('Нужен .docx. Старый формат .doc Word сюда не открывается — пересохраните документ.')
      return
    }

    if (file.size > MAX_FILE_SIZE) {
      setResult(null)
      setError(`«${file.name}» весит ${formatBytes(file.size)} — это больше ${formatBytes(MAX_FILE_SIZE)}.`)
      return
    }

    setError('')
    setLoading(true)
    setResult(null)

    try {
      const converted = await docxToMarkdown(await file.arrayBuffer())
      setResult({
        markdown: converted.markdown,
        images: converted.images,
        name: file.name,
        size: file.size,
      })
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Не удалось разобрать документ.')
    } finally {
      setLoading(false)
    }
  }

  function download() {
    if (!result?.markdown) return

    const blob = new Blob([result.markdown], { type: 'text/markdown;charset=utf-8' })
    downloadBlob(blob, fileNameWithExt(result.name, 'md'))
  }

  return (
    <>
      <div
        className={cx('dropzone', dragging && 'dropzone--active')}
        onDragOver={(event) => {
          event.preventDefault()
          setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault()
          setDragging(false)
          void loadFile(event.dataTransfer.files)
        }}
      >
        <p>Перетащите документ Word (.docx)</p>
        <Button variant="primary" disabled={loading} onClick={() => fileInputRef.current?.click()}>
          {loading ? 'Читаем…' : 'Выбрать файл'}
        </Button>
        <input
          ref={fileInputRef}
          type="file"
          accept={DOCX_ACCEPT}
          hidden
          onChange={(event) => {
            void loadFile(event.target.files)
            event.target.value = ''
          }}
        />
      </div>

      {error && <Callout tone="error">{error}</Callout>}

      {!result && !loading && !error && (
        <Callout>
          Файл никуда не уходит: разбор идёт во вкладке. Сложное оформление Word (колонтитулы, текстовые
          поля) в Markdown не переносится — остаются заголовки, списки, таблицы и выделения.
        </Callout>
      )}

      {result && !result.markdown.trim() && (
        <Callout tone="error">В документе не нашлось текста, который можно превратить в Markdown.</Callout>
      )}

      {result && result.markdown.trim() && stats && (
        <>
          <Stats
            items={[
              { label: 'Файл', value: result.name },
              { label: 'Размер', value: formatBytes(result.size) },
              { label: 'Символов', value: count(stats.chars) },
              { label: 'Слов', value: count(stats.words) },
              { label: 'Заголовков', value: stats.headings },
              ...(stats.tables > 0 ? [{ label: 'Таблиц', value: stats.tables }] : []),
              ...(result.images > 0 ? [{ label: 'Картинок пропущено', value: result.images }] : []),
            ]}
          />

          {result.images > 0 && (
            <Callout>Картинки из Word в Markdown не вставляются — остался только текст вокруг них.</Callout>
          )}

          <Field
            label="Markdown"
            action={
              <Toolbar>
                <CopyButton value={result.markdown} />
                <Button variant="ghost" className="btn--compact" onClick={download}>
                  Скачать .md
                </Button>
              </Toolbar>
            }
          >
            <TextArea className="markdown-field" value={result.markdown} readOnly />
          </Field>
        </>
      )}
    </>
  )
}

function count(value: number) {
  return value.toLocaleString('ru-RU')
}
