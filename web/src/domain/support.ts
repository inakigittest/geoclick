import type { Incident } from './types'

/** An incident needs at least this much description to be actionable (CU-08). */
export const MIN_INCIDENT_DESCRIPTION = 10

/** K7's target: the first answer within 24 hours (counted straight, as K7 measures it for now). */
export const RESPONSE_TARGET_HOURS = 24

/** Hours from the report to the first answer, or until `now` while it waits. */
export function hoursWaiting(incident: Pick<Incident, 'createdAt' | 'respondedAt'>, now: Date): number {
  const end = incident.respondedAt ? Date.parse(incident.respondedAt) : now.getTime()
  return Math.max(0, (end - Date.parse(incident.createdAt)) / 3_600_000)
}
