export type ReputationSummary = {
  ratings: number | null
  wallets: number | null
  average: number | null
  averagePerWallet: boolean
  ranked: boolean | null
  hasRatings: boolean
}

const object = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
const number = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null
const count = (value: unknown): number | null => {
  const n = number(value)
  return n !== null && Number.isSafeInteger(n) ? n : null
}

/** Indexed ERC-8004 ratings, not service checks or proof of completed work. Never coerce database values. */
export function readReputation(raw: unknown): ReputationSummary {
  const ratings = object(object(raw).ratings)
  const total = count(ratings.count)
  const wallets = count(ratings.uniqueReviewers)
  const hasRatings = (total ?? 0) > 0 || (wallets ?? 0) > 0
  const walletAverage = number(ratings.walletAvg)
  return {
    ratings: total,
    wallets,
    average: hasRatings ? walletAverage ?? number(ratings.avg) : null,
    averagePerWallet: walletAverage !== null,
    // The directory's ranking threshold is five distinct rating wallets, not five entries.
    ranked: wallets === null ? null : wallets >= 5,
    hasRatings,
  }
}
