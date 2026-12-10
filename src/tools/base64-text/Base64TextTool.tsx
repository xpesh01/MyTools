import { useDeferredValue, useMemo, useState } from 'react'
import {
  Button,
  Callout,
  Checkbox,
  CopyButton,
  Field,
  SegmentedControl,
  Stats,
  TextArea,
  Toolbar,
} from '../../components/ui.tsx'
import { formatBytes } from '../../lib/format.ts'
import { decodeText, encodeText } from './base64Text.ts'
import './Base64TextTool.css'

type Mode = 'encode' | 'decode'

export default function Base64TextTool() {
  const [mode, setMode] = useState<Mode>('encode')
  const [input, setInput] = useState('')
  const [urlSafe, setUrlSafe] = useState(false)
  const [wrap, setWrap] = useState(false)

  const deferredInput = useDeferredValue(input)

  const result = useMemo(() => {
    if (mode === 'encode') {
      const { base64, bytes } = encodeText(deferredInput, { urlSafe, wrap })
      return { output: base64, error: '', bytes }
    }
    const decoded = decodeText(deferredInput)
    return decoded.ok
      ? { output: decoded.text, error: '', bytes: decoded.bytes }
      : { output: '', error: decoded.error, bytes: 0 }
  }, [deferredInput, mode, urlSafe, wrap])

  function switchMode(next: Mode) {
    if (next === mode) return
    // Результат становится новым входом — так удобно проверять туда-обратно.
    if (result.output && !result.error) setInput(result.output)
    setMode(next)
  }

  const isEncode = mode === 'encode'

  return (
    <div className="tool-body">
      <Toolbar>
        <SegmentedControl<Mode>
          value={mode}
          onChange={switchMode}
          label="Направление конвертации"
          options={[
            { value: 'encode', label: 'Текст → base64' },
            { value: 'decode', label: 'base64 → текст' },
          ]}
        />
        {isEncode && (
          <>
            <Checkbox label="URL-safe (- и _ без =)" checked={urlSafe} onChange={setUrlSafe} />
            <Checkbox label="Переносы по 76 символов" checked={wrap} onChange={setWrap} />
          </>
        )}
      </Toolbar>

      <div className="tool-panels">
        <Field
          label={isEncode ? 'Текст' : 'base64'}
          action={
            <Button variant="ghost" className="btn--compact" disabled={!input} onClick={() => setInput('')}>
              Очистить
            </Button>
          }
          hint={
            isEncode
              ? 'Текст кодируется в UTF-8, так что кириллица и эмодзи переживут обратное преобразование.'
              : 'Подходят обычный и URL-safe алфавит, переносы строк, строка без = и data URL целиком.'
          }
        >
          <TextArea
            value={input}
            onChange={(event) => setInput(event.target.value)}
            placeholder={isEncode ? 'Привет, мир!' : '0J/RgNC40LLQtdGCLCDQvNC40YAh'}
            className="b64t-area"
          />
        </Field>

        <Field
          label={isEncode ? 'base64' : 'Текст'}
          action={
            <span className="b64t-actions">
              <Button
                variant="ghost"
                className="btn--compact"
                disabled={!result.output}
                title="Подставить результат во вход и сменить направление"
                onClick={() => switchMode(isEncode ? 'decode' : 'encode')}
              >
                ⇄ Обратно
              </Button>
              <CopyButton value={result.output} />
            </span>
          }
        >
          <TextArea value={result.output} readOnly className="b64t-area" />
        </Field>
      </div>

      {result.error ? (
        <Callout tone="error">{result.error}</Callout>
      ) : (
        input && (
          <Stats
            items={[
              { label: 'Символов текста', value: [...(isEncode ? input : result.output)].length },
              { label: 'Байт UTF-8', value: formatBytes(result.bytes) },
              {
                label: 'Длина base64',
                value: (isEncode ? result.output : input).replace(/\s+/g, '').length,
              },
            ]}
          />
        )
      )}
    </div>
  )
}
