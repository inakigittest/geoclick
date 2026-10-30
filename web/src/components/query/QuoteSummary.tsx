import type { BalanceCheck, RequestIssue } from '../../domain/effort'
import type { IsoDate, Quote } from '../../domain/types'
import { formatDate } from '../../utils/dates'
import { formatCredits, formatInteger } from '../../utils/format'
import { Button, LinkButton } from '../ui/Button'

const factorFormat = new Intl.NumberFormat('es-CL', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const yearsFormat = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 1 })

function requestMessage(issue: RequestIssue): string | null {
  switch (issue.code) {
    case 'periodo_corto':
      return `Inundaciones, aluviones e incendios necesitan al menos ${issue.minYears} año de período.`
    case 'fechas_invalidas':
      return 'La fecha de inicio debe ser anterior a la de término.'
    case 'comparacion_invalida':
      return 'La fecha de comparación debe ser anterior al final del período.'
    case 'comparacion_sin_imagenes':
      return 'La comparación necesita el servicio de imágenes.'
    default:
      // Area and empty-selection issues are shown where they arise.
      return null
  }
}

/** What made a line cost what it costs, in plain words. */
function factors(line: Quote['lines'][number], years: number): string[] {
  const notes: string[] = []
  if (line.estimatedScenes) notes.push(`~${formatInteger(line.estimatedScenes)} pasadas de radar`)
  if (line.areaFactor === 2) notes.push('× 2 por área sobre 25 km²')
  if (line.periodFactor !== 1) notes.push(`× ${factorFormat.format(line.periodFactor)} por ${yearsFormat.format(years)} años`)
  return notes
}

interface QuoteSummaryProps {
  quote: Quote | null
  /** The earlier window, when the query compares periods. */
  comparison?: { dateFrom: IsoDate; dateTo: IsoDate }
  requestIssues: RequestIssue[]
  balanceCheck: BalanceCheck | null
  submitting: boolean
  submitError: string | null
  onSubmit: () => void
}

/** Step 4 of the first query: the price with its reasons, the balance after, and the one action. */
export function QuoteSummary({ quote, comparison, requestIssues, balanceCheck, submitting, submitError, onSubmit }: QuoteSummaryProps) {
  const messages = requestIssues.map(requestMessage).filter((text): text is string => text !== null)
  const canSubmit = quote !== null && messages.length === 0 && balanceCheck?.ok === true && !submitting

  return (
    <section aria-labelledby="costo-titulo" className="flex flex-col gap-3 border-t border-line pt-4">
      <h2 id="costo-titulo" className="sr-only">
        Costo
      </h2>

      {quote ? (
        <>
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-sm text-muted">Total</span>
            <span className="num text-[28px] font-medium leading-none text-ink">{formatCredits(quote.totalCredits)}</span>
          </div>
          {balanceCheck?.ok && (
            <p className="num flex justify-between text-sm text-muted">
              <span>Saldo después</span>
              <span>{formatCredits(balanceCheck.balanceAfter)}</span>
            </p>
          )}

          <details className="group text-sm">
            <summary className="cursor-pointer text-ink underline decoration-control underline-offset-4 hover:decoration-ink">
              Cómo se calcula
            </summary>
            <ul className="mt-2 flex flex-col gap-2">
              {quote.lines.map((line) => (
                <li key={line.task} className="flex justify-between gap-3">
                  <span className="min-w-0">
                    <span className="text-ink">{line.label}</span>
                    {factors(line, quote.periodYears).map((note) => (
                      <span key={note} className="block text-[13px] text-muted">
                        {note}
                      </span>
                    ))}
                  </span>
                  <span className="num shrink-0 text-ink">{formatInteger(line.credits)}</span>
                </li>
              ))}
              {comparison && (
                <li className="flex justify-between gap-3">
                  <span className="min-w-0">
                    <span className="text-ink">Comparación con otro período</span>
                    <span className="block text-[13px] text-muted">Incluida en Imágenes; escena hasta el {formatDate(comparison.dateTo)}</span>
                  </span>
                  <span className="num shrink-0 text-ink">0</span>
                </li>
              )}
              {quote.bundleDiscountCredits > 0 && (
                <li className="flex justify-between gap-3">
                  <span className="text-ink">Descuento del informe completo</span>
                  <span className="num shrink-0 text-ink">−{formatInteger(quote.bundleDiscountCredits)}</span>
                </li>
              )}
            </ul>
            <p className="mt-2 text-[13px] text-muted">
              Es un estimado: se confirma al revisar las imágenes disponibles. Solo se cobra lo que se entrega.
            </p>
          </details>
        </>
      ) : (
        <p className="text-sm text-muted">Elige al menos un servicio para ver el costo.</p>
      )}

      {messages.map((text) => (
        <p key={text} className="rounded-md bg-pill-negative-bg px-3 py-2 text-sm text-pill-negative-ink">
          {text}
        </p>
      ))}

      {balanceCheck && !balanceCheck.ok && balanceCheck.reason === 'saldo_insuficiente' && (
        <div className="flex flex-col gap-2 rounded-md bg-pill-warning-bg px-3 py-2 text-sm text-pill-warning-ink">
          <p>Te faltan {formatCredits(balanceCheck.missingCredits)} para esta consulta.</p>
          <LinkButton to="/creditos" variant="secondary" className="self-start">
            Recargar créditos
          </LinkButton>
        </div>
      )}
      {balanceCheck && !balanceCheck.ok && balanceCheck.reason === 'tope_mensual' && (
        <p className="rounded-md bg-pill-warning-bg px-3 py-2 text-sm text-pill-warning-ink">
          Supera el tope mensual que fijó tu organización: este mes te quedan {formatCredits(balanceCheck.remainingThisMonth)}.
        </p>
      )}

      {submitError && (
        <p role="alert" className="rounded-md bg-pill-negative-bg px-3 py-2 text-sm text-pill-negative-ink">
          {submitError}
        </p>
      )}

      <Button size="lg" className="w-full" disabled={!canSubmit} onClick={onSubmit}>
        {submitting ? 'Creando la consulta…' : quote ? `Consultar por ${formatCredits(quote.totalCredits)}` : 'Consultar'}
      </Button>
    </section>
  )
}
