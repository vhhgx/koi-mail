export const MAX_RATE_LIMIT_BUCKETS = 10_000

export const agentDevicePollBuckets = new Map<string, { count: number, resetAt: number }>()

export const agentRateLimitBuckets = new Map<string, { count: number, resetAt: number }>()

export function pruneRateLimitBuckets(buckets: Map<string, { resetAt: number }>, now: number) {
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(key)
  }
  if (buckets.size < MAX_RATE_LIMIT_BUCKETS) return

  const removeCount = buckets.size - MAX_RATE_LIMIT_BUCKETS + Math.ceil(MAX_RATE_LIMIT_BUCKETS * 0.1)
  const oldestKeys = [...buckets.entries()]
    .sort((left, right) => left[1].resetAt - right[1].resetAt)
    .slice(0, removeCount)
    .map(([key]) => key)
  for (const key of oldestKeys) buckets.delete(key)
}
