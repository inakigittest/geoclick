import type { CreditMovement } from './types'

export interface MovementRow extends CreditMovement {
  /** The balance right after this movement. */
  balanceAfter: number
}

/**
 * Movements newest first, each with the balance it left, computed in date
 * order so the top row's balance is always the account's balance (CU-16).
 */
export function withRunningBalance(movements: CreditMovement[]): MovementRow[] {
  let balance = 0
  return [...movements]
    .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt))
    .map((movement) => ({ ...movement, balanceAfter: (balance += movement.credits) }))
    .reverse()
}

/** Net credits spent in the month of `now`: consumption less refunds. */
export function spentInMonth(movements: CreditMovement[], now: Date): number {
  return movements
    .filter((movement) => {
      const date = new Date(movement.createdAt)
      const spending = movement.type === 'consumo' || movement.type === 'devolucion'
      return spending && date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth()
    })
    .reduce((sum, movement) => sum - movement.credits, 0)
}
