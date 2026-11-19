// Postgres error codes that mean "this transaction lost a race, run it again".
// 40001 = serialization_failure, 40P01 = deadlock_detected.
const RETRYABLE_CODES = new Set(["40001", "40P01"]);
const MAX_ATTEMPTS = 3;
const BASE_DELAY_MS = 50;
const MAX_DELAY_MS = 400;

/** Drizzle may wrap the driver error, so check the error and its causes. */
export function isRetryablePgError(error: unknown): boolean {
  let current: unknown = error;
  for (let depth = 0; depth < 4 && current; depth++) {
    const code = (current as { code?: unknown }).code;
    if (typeof code === "string" && RETRYABLE_CODES.has(code)) return true;
    current = (current as { cause?: unknown }).cause;
  }
  return false;
}

/**
 * Runs a database transaction again when Postgres reports a serialization
 * failure or deadlock. Waits between attempts with exponential backoff and
 * full jitter, and gives up after MAX_ATTEMPTS.
 *
 * Keep external calls (payment gateways, email) out of `work`. Those calls
 * cannot be rolled back, so a retry would repeat them.
 */
export async function withRetry<T>(work: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await work();
    } catch (error) {
      if (attempt >= MAX_ATTEMPTS || !isRetryablePgError(error)) throw error;
      const cap = Math.min(MAX_DELAY_MS, BASE_DELAY_MS * 2 ** (attempt - 1));
      await new Promise(resolve => setTimeout(resolve, Math.random() * cap));
    }
  }
}
