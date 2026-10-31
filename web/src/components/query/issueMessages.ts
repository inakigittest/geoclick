import type { AreaIssue } from '../../domain/areaValidation'
import type { RequestIssue } from '../../domain/effort'
import { SERVICES, TASKS } from '../../domain/pricing'
import type { QueryRejection } from '../../services/contracts'
import { formatDate } from '../../utils/dates'
import { formatCredits, formatKm2 } from '../../utils/format'

/** Why the area cannot be queried, in one sentence (CP-04, CP-05). */
export function areaIssueMessage(issue: AreaIssue): string {
  switch (issue.code) {
    case 'area_excede_tipo':
      return `Supera el máximo de una cuenta normal (${issue.limitKm2} km²). Reduce el área o pasa a usuario avanzado, que permite hasta 81 km² con precio doble sobre 25 km².`
    case 'area_excede_maximo':
      return `Supera el máximo de GeoClick! (${issue.limitKm2} km²). Reduce el área.`
    case 'fuera_de_chile':
      return `${formatKm2(issue.outsideKm2)} del área quedan fuera de Chile continental. GeoClick! cubre el territorio continental y su mar costero, sin Rapa Nui ni Juan Fernández.`
    case 'sin_tierra':
      return 'El área está toda en el mar. Incluye parte de la costa.'
  }
}

/**
 * What is wrong with the rest of the request. Null for the area and empty-selection
 * issues, which the form shows where they arise.
 */
export function requestIssueMessage(issue: RequestIssue): string | null {
  switch (issue.code) {
    case 'periodo_corto':
      return `Inundaciones, aluviones e incendios necesitan al menos ${issue.minYears} año de período.`
    case 'fechas_invalidas':
      return 'La fecha de inicio debe ser anterior a la de término.'
    case 'comparacion_invalida':
      return 'La fecha de comparación debe ser anterior al final del período.'
    case 'comparacion_sin_imagenes':
      return 'La comparación necesita el servicio de imágenes.'
    case 'servicio_no_disponible':
      return `${SERVICES[issue.service].label} no está disponible por ahora. Quítalo de la consulta.`
    case 'sin_imagenes': {
      const window = `${formatDate(issue.dateFrom)} y ${formatDate(issue.dateTo)}`
      const where = issue.comparison ? `en el período de comparación, entre ${window}` : `entre ${window}`
      return `No hay escenas de ${issue.source} ${where} para «${TASKS[issue.task].label}». Amplía las fechas; no se cobró.`
    }
    default:
      return null
  }
}

const AREA_CODES = new Set<string>(['area_excede_tipo', 'area_excede_maximo', 'fuera_de_chile', 'sin_tierra'])

/** The server's verdict on a query, in words: each problem, or what the balance lacks. */
export function queryRejectionMessage(rejection: QueryRejection): string {
  if (rejection.reason === 'saldo') {
    const { check } = rejection
    return check.reason === 'saldo_insuficiente'
      ? `Te faltan ${formatCredits(check.missingCredits)} para esta consulta.`
      : `Supera el tope mensual que fijó tu organización: este mes te quedan ${formatCredits(check.remainingThisMonth)}.`
  }
  const messages = rejection.issues
    .map((issue) => (AREA_CODES.has(issue.code) ? areaIssueMessage(issue as AreaIssue) : requestIssueMessage(issue as RequestIssue)))
    .filter((text): text is string => text !== null)
  return messages.length > 0 ? messages.join(' ') : 'El servidor no aceptó la consulta. Revisa el área y el período.'
}
