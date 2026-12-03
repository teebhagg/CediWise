type SafeFailure =
  | { kind: 'known_error'; name: 'AbortError' | 'SyntaxError' | 'TimeoutError' | 'TypeError' }
  | { kind: 'database_error'; code: string }
  | { kind: 'provider_error'; status: number }
  | { kind: 'unknown_error' }

function safeErrorName(name: string): 'AbortError' | 'SyntaxError' | 'TimeoutError' | 'TypeError' | null {
  switch (name) {
    case 'AbortError':
    case 'SyntaxError':
    case 'TimeoutError':
    case 'TypeError':
      return name
    default:
      return null
  }
}

/** Keep useful failure categories while excluding request data and provider messages. */
export function safeFailure(error: unknown): SafeFailure {
  if (error instanceof Error) {
    const name = safeErrorName(error.name)
    if (name) return { kind: 'known_error', name }
  }

  if (error && typeof error === 'object') {
    if ('status' in error) {
      const status = error.status
      if (typeof status === 'number' && status >= 100 && status <= 599) {
        return { kind: 'provider_error', status }
      }
    }
    if ('code' in error) {
      const code = error.code
      if (typeof code === 'number' && code >= 100 && code <= 599) {
        return { kind: 'provider_error', status: code }
      }
    }
    if ('code' in error) {
      const code = error.code
      if (typeof code === 'string' && /^[A-Z0-9_]{1,24}$/.test(code)) {
        return { kind: 'database_error', code }
      }
    }
  }

  return { kind: 'unknown_error' }
}
