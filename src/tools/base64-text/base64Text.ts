export interface EncodeOptions {
  /** Алфавит RFC 4648 §5: `-` и `_` вместо `+` и `/`, без `=` в конце */
  urlSafe: boolean
  /** Переносить строки через каждые 76 символов, как в MIME */
  wrap: boolean
}

export type DecodeResult =
  | { ok: true; text: string; bytes: number }
  | { ok: false; error: string }

const MIME_LINE = 76

/** Текст → base64 через UTF-8, так что кириллица и эмодзи кодируются корректно. */
export function encodeText(text: string, { urlSafe, wrap }: EncodeOptions) {
  const bytes = new TextEncoder().encode(text)
  let result = bytesToBase64(bytes)

  if (urlSafe) {
    result = result.replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
  }
  if (wrap) {
    result = result.match(new RegExp(`.{1,${MIME_LINE}}`, 'g'))?.join('\n') ?? ''
  }

  return { base64: result, bytes: bytes.length }
}

/**
 * base64 → текст. Принимает и обычный, и url-safe алфавит, переносы строк,
 * пропущенный padding и префикс data URL.
 */
export function decodeText(input: string): DecodeResult {
  let source = input.trim()
  if (!source) return { ok: false, error: '' }

  const dataUrl = /^data:[^,]*;base64,/i.exec(source)
  if (dataUrl) source = source.slice(dataUrl[0].length)

  const cleaned = source.replace(/\s+/g, '').replaceAll('-', '+').replaceAll('_', '/')
  const invalid = /[^A-Za-z0-9+/=]/.exec(cleaned)
  if (invalid) {
    return { ok: false, error: `Недопустимый для base64 символ «${invalid[0]}».` }
  }

  const body = cleaned.replace(/=+$/, '')
  if (body.includes('=')) {
    return { ok: false, error: 'Знак «=» может стоять только в конце строки.' }
  }
  if (body.length % 4 === 1) {
    return { ok: false, error: 'Строка обрывается: лишний символ в конце, длина не сходится.' }
  }

  const padded = body + '='.repeat((4 - (body.length % 4)) % 4)
  const binary = atob(padded)
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0))

  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
    return { ok: true, text, bytes: bytes.length }
  } catch {
    return {
      ok: false,
      error: 'Данные декодировались, но это не текст в UTF-8 — скорее всего, двоичный файл.',
    }
  }
}

function bytesToBase64(bytes: Uint8Array) {
  // String.fromCharCode с большим массивом аргументов упирается в лимит стека — идём кусками.
  const CHUNK = 0x8000
  let binary = ''
  for (let index = 0; index < bytes.length; index += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(index, index + CHUNK))
  }
  return btoa(binary)
}
