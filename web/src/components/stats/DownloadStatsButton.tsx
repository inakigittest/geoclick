import { Download } from 'iconoir-react'
import { useState } from 'react'
import { summarizeEarnings, type EarningsPeriod } from '../../domain/earnings'
import { statsFileName, statsWorkbook } from '../../domain/statsWorkbook'
import { useSession } from '../../hooks/useSession'
import { Button } from '../ui/Button'

const PERIOD_TEXT: Record<EarningsPeriod, string> = { mes: 'de este mes', '12m': 'de los últimos 12 meses', todo: 'desde el inicio' }

/** Step 9.2: the indicators and the earnings of the chosen period in one .xlsx, built in the browser. */
export function DownloadStatsButton({ period }: { period: EarningsPeriod }) {
  const { backend } = useSession()
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  async function download() {
    setBusy(true)
    setFailed(false)
    try {
      // The writer (with its zip) loads only when someone asks for the file.
      const [stats, earnings, { default: writeXlsxFile }] = await Promise.all([
        backend.admin.stats(),
        backend.admin.earnings(),
        import('write-excel-file/browser'),
      ])
      const generatedAt = new Date()
      const sheets = statsWorkbook({ stats, earnings: summarizeEarnings(earnings, period, generatedAt), period, generatedAt })
      await writeXlsxFile(sheets, { fontFamily: 'Calibri', fontSize: 11 }).toFile(statsFileName(generatedAt))
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col items-start gap-1.5 sm:items-end">
      <Button variant="secondary" onClick={download} disabled={busy} aria-describedby={failed ? 'excel-error' : undefined}>
        <Download width={16} height={16} strokeWidth={1.6} aria-hidden="true" />
        {busy ? 'Preparando el Excel…' : 'Descargar Excel'}
      </Button>
      <p className="text-[13px] text-muted">
        Indicadores y ganancias {PERIOD_TEXT[period]}
      </p>
      {failed && (
        <p id="excel-error" role="alert" className="text-[13px] text-negative">
          No se pudo armar el archivo. Intenta de nuevo.
        </p>
      )}
    </div>
  )
}
