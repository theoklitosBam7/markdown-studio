/** Storage can be blocked or full, and preferences then apply to the session only. */
export function isExpectedStorageError(error: unknown): error is DOMException {
  return (
    error instanceof DOMException &&
    (error.name === 'SecurityError' || error.name === 'QuotaExceededError')
  )
}
