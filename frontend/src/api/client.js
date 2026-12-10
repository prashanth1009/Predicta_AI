const DEFAULT_API_URL = 'http://localhost:8000'

function getConfiguredApiUrl() {
  if (typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_URL) {
    return import.meta.env.VITE_API_URL
  }
  return DEFAULT_API_URL
}

/**
 * Structured error returned by FastAPI requests.
 */
export class ApiError extends Error {
  constructor(message, { status = 0, code = null, detail = null } = {}) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.detail = detail ?? message
    this.isUnauthorized = status === 401
    this.isSuspended =
      status === 403 &&
      typeof this.detail === 'string' &&
      this.detail.toLowerCase().includes('suspended')
    this.isForbidden = status === 403 && !this.isSuspended
    this.isNotFound = status === 404
    this.isConflict = status === 409
    this.isValidationError = status === 422
    this.isRateLimited = status === 429
    this.isServiceUnavailable = status === 503
  }
}

export function formatErrorDetail(payload, fallback = 'Request failed') {
  if (!payload || typeof payload !== 'object') return fallback
  const { detail } = payload
  if (typeof detail === 'string' && detail.trim()) return detail
  if (Array.isArray(detail) && detail.length > 0) {
    return detail
      .map((item) => {
        if (typeof item === 'string') return item
        const loc = Array.isArray(item?.loc) ? item.loc.slice(1).join('.') : ''
        const msg = item?.msg || 'Validation error'
        return loc ? `${loc}: ${msg}` : msg
      })
      .join('; ')
  }
  return fallback
}

/**
 * Create an API request function bound to a base URL and fetch implementation.
 */
export function createApiRequest({
  apiUrl = getConfiguredApiUrl(),
  fetchImpl = (...args) => globalThis.fetch(...args),
  timeoutMs = 15000,
} = {}) {
  const normalizedBaseUrl = apiUrl.replace(/\/+$/, '')

  return async function apiRequest(path, session, options = {}) {
    const {
      requireAuth = true,
      signal,
      timeoutMs: requestTimeoutMs = timeoutMs,
      ...fetchOptions
    } = options

    if (requireAuth && !session?.access_token) {
      throw new ApiError('You must be signed in to access this resource.', {
        status: 401,
        code: 'AUTH_REQUIRED',
        detail: 'You must be signed in to access this resource.',
      })
    }

    const headers = new Headers(fetchOptions.headers || {})
    if (session?.access_token) {
      headers.set('Authorization', `Bearer ${session.access_token}`)
    }

    const requestController = new AbortController()
    let timedOut = false
    const abortFromCaller = () => requestController.abort(signal?.reason)
    if (signal?.aborted) {
      abortFromCaller()
    } else {
      signal?.addEventListener('abort', abortFromCaller, { once: true })
    }
    const timeoutId = setTimeout(() => {
      timedOut = true
      requestController.abort()
    }, requestTimeoutMs)

    try {
      let response
      try {
        response = await fetchImpl(`${normalizedBaseUrl}${path}`, {
          ...fetchOptions,
          headers,
          signal: requestController.signal,
        })
      } catch (error) {
        if (timedOut) {
          throw new ApiError('The API request timed out. Please try again.', {
            status: 504,
            code: 'REQUEST_TIMEOUT',
          })
        }
        if (error?.name === 'AbortError') throw error
        throw new ApiError('Unable to reach the Predicta AI API server.', {
          status: 503,
          code: 'NETWORK_ERROR',
          detail: error?.message || 'Network error',
        })
      }

      const contentType = response.headers?.get?.('content-type') || ''
      const isJson = contentType.includes('application/json')

      if (!response.ok) {
        let payload = null
        if (isJson) {
          payload = await response.json().catch(() => null)
        } else {
          const text = await response.text().catch(() => '')
          if (text) payload = { detail: text }
        }
        const fallback = `Request failed (${response.status})`
        const message = formatErrorDetail(payload, fallback)
        throw new ApiError(message, {
          status: response.status,
          code: payload?.code || null,
          detail: message,
        })
      }

      if (response.status === 204) return null
      if (!isJson) return await response.text()
      return await response.json()
    } catch (error) {
      if (timedOut && !(error instanceof ApiError)) {
        throw new ApiError('The API request timed out. Please try again.', {
          status: 504,
          code: 'REQUEST_TIMEOUT',
        })
      }
      throw error
    } finally {
      clearTimeout(timeoutId)
      signal?.removeEventListener('abort', abortFromCaller)
    }
  }
}

export const apiRequest = createApiRequest()
