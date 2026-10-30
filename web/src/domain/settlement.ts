import type { Quote, TaskId } from './types'

export interface Settlement {
  chargedCredits: number
  refundedCredits: number
}

/**
 * P2 step 8: charge only what was delivered. Each failed task gives back its
 * own credits; under the full-report discount it gives back its share of the
 * discounted total, so a refund never exceeds what was paid for it.
 */
export function settle(quote: Quote, failedTasks: TaskId[]): Settlement {
  const failed = quote.lines.filter((line) => failedTasks.includes(line.task))
  const failedCredits = failed.reduce((sum, line) => sum + line.credits, 0)
  const refundedCredits =
    failedCredits === quote.subtotalCredits
      ? quote.totalCredits
      : Math.floor((failedCredits * quote.totalCredits) / quote.subtotalCredits)
  return { chargedCredits: quote.totalCredits - refundedCredits, refundedCredits }
}
