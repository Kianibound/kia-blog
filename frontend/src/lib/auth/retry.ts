/**
 * Bounded retry for transient "unavailable" account lookups.
 *
 * A cold backend (Faable/Neon waking up) can make the first /auth/me hop
 * time out even though the session is perfectly valid. Without a retry
 * the dashboard rendered its unavailable page and the reader had to
 * refresh by hand several times until the backend was warm. Retrying
 * inside the same request keeps the loading skeleton up and lands the
 * real content on the first visit; a genuinely down backend still
 * fails closed after the bounded attempts.
 */
export const ACCOUNT_LOOKUP_RETRY_DELAYS_MS = [700, 1_600] as const;

export async function retryUnavailable<T extends { status: string }>(
  attempt: () => Promise<T>,
  delaysMs: readonly number[] = ACCOUNT_LOOKUP_RETRY_DELAYS_MS,
  sleep: (ms: number) => Promise<void> = (ms) =>
    new Promise((resolve) => setTimeout(resolve, ms)),
): Promise<T> {
  let result = await attempt();
  for (const delay of delaysMs) {
    if (result.status !== "unavailable") return result;
    await sleep(delay);
    result = await attempt();
  }
  return result;
}
