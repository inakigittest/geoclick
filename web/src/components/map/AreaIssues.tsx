import { Link } from 'react-router-dom'
import type { AreaIssue } from '../../domain/areaValidation'
import { areaIssueMessage } from '../query/issueMessages'

/** Why the area cannot be queried, in one sentence each (CP-04, CP-05). */
export function AreaIssues({ issues }: { issues: AreaIssue[] }) {
  if (issues.length === 0) return null
  return (
    <ul className="flex flex-col gap-2">
      {issues.map((issue) => (
        <li key={issue.code} className="rounded-md bg-pill-negative-bg px-3 py-2 text-sm text-pill-negative-ink">
          {areaIssueMessage(issue)}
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
