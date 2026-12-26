import { isAxiosError, type AxiosInstance } from 'axios'

const delays = [0, 1_000, 2_000, 4_000, 8_000, 12_000]
const temporaryStatuses = [408, 502, 503, 504]

export const demoPreparing = 'Estamos preparando o ambiente de demonstração. Isso pode levar alguns segundos.'

export function isTemporaryReadError(error: unknown) {
  if (!isAxiosError(error)) return false
  if (error.response) return temporaryStatuses.includes(error.response.status)
  return ['ERR_NETWORK', 'ECONNABORTED', 'ETIMEDOUT'].includes(error.code ?? '')
}

function wait(ms: number, signal: AbortSignal) {
  signal.throwIfAborted()
  if (ms === 0) return Promise.resolve()
  return new Promise<void>((resolve, reject) => {
    function cancel() {
      clearTimeout(timer)
      reject(signal.reason)
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', cancel)
      resolve()
    }, ms)
    signal.addEventListener('abort', cancel, { once: true })
  })
}

export async function readDemo<T>(
  api: AxiosInstance, path: string, signal: AbortSignal, retryDelays = delays,
): Promise<T> {
  for (const [attempt, delay] of retryDelays.entries()) {
    await wait(delay, signal)
    signal.throwIfAborted()
    try {
      const response = await api.get<T>(path, { signal, timeout: 15_000 })
      return response.data
    } catch (error) {
      if (signal.aborted || !isTemporaryReadError(error) || attempt === retryDelays.length - 1) throw error
    }
  }
  throw new Error('Nenhuma tentativa de leitura configurada.')
}
