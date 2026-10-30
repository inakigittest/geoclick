import { Link } from 'react-router-dom'
import type { AreaIssue } from '../../domain/areaValidation'
import { formatKm2 } from '../../utils/format'

function message(issue: AreaIssue): string {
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

/** Why the area cannot be queried, in one sentence each (CP-04, CP-05). */
export function AreaIssues({ issues }: { issues: AreaIssue[] }) {
  if (issues.length === 0) return null
  return (
    <ul className="flex flex-col gap-2">
      {issues.map((issue) => (
        <li key={issue.code} className="rounded-md bg-pill-negative-bg px-3 py-2 text-sm text-pill-negative-ink">
          {message(issue)}
          {issue.code === 'area_excede_tipo' && (
            <Link to="/creditos#tipo-usuario" className="mt-1 block font-medium underline underline-offset-4">
              Pasar a avanzado
            </Link>
          )}
        </li>
      ))}
    </ul>
  )
}
