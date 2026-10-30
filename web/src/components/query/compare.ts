import type { IsoDate } from '../../domain/types'
import { windowEnding, yearsBefore } from '../../utils/dates'

export type ComparePreset = '1' | '3' | '5' | 'otra'

export interface CompareChoice {
  enabled: boolean
  preset: ComparePreset
  /** Only for `otra`: the date the earlier window ends on. */
  date: IsoDate
}

/** The earlier scene is the most recent clear one in this many days. */
export const COMPARE_WINDOW_DAYS = 60

/** The window a choice stands for, measured back from the end of the main period. */
export function compareWindow(choice: CompareChoice, mainDateTo: IsoDate): { dateFrom: IsoDate; dateTo: IsoDate } {
  const end = choice.preset === 'otra' ? choice.date : yearsBefore(mainDateTo, Number(choice.preset))
  return windowEnding(end, COMPARE_WINDOW_DAYS)
}
