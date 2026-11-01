import type { ReactNode } from 'react'
import { COVER_CLASSES } from '../../domain/legends'
import type { ClimateHistoryData, CoverData, FloodData, MonthlySeries, SeasonData, TerrainData } from '../../domain/types'
import { formatDate } from '../../utils/dates'
import { formatInteger, formatReturnPeriod } from '../../utils/format'
import { MonthlyChart } from '../charts/MonthlyChart'

const one = new Intl.NumberFormat('es-CL', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
const two = new Intl.NumberFormat('es-CL', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const signed = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 2, signDisplay: 'always' })

function Panel({ title, children, className = '' }: { title: string; children: ReactNode; className?: string }) {
  return (
    <section className={`flex flex-col gap-4 rounded-lg border border-line p-5 ${className}`}>
      <h3 className="text-base font-medium text-ink">{title}</h3>
      {children}
    </section>
  )
}

/** Figures in a divided strip: label above, value below (app-screens.md §5). */
function Figures({ items }: { items: { label: string; value: string; note?: string }[] }) {
  return (
    <dl className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4">
      {items.map((item) => (
        <div key={item.label} className="flex flex-col gap-1">
          <dt className="text-xs text-muted">{item.label}</dt>
          <dd className="num text-xl text-ink">{item.value}</dd>
          {item.note && <dd className="text-xs text-muted">{item.note}</dd>}
        </div>
      ))}
    </dl>
  )
}

function Table({ head, rows, numeric }: { head: string[]; rows: ReactNode[][]; numeric: boolean[] }) {
  return (
    <table className="w-full text-sm">
      <thead>
        <tr>
          {head.map((cell, i) => (
            <th key={cell} scope="col" className={`pb-2 text-xs font-normal text-muted ${numeric[i] ? 'text-right' : 'text-left'}`}>
              {cell}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row, r) => (
          <tr key={r} className="border-t border-rule">
            {row.map((cell, i) => (
              <td key={i} className={`py-2 text-ink ${numeric[i] ? 'num text-right' : ''}`}>
                {cell}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

const share = (part: number, whole: number) => (whole > 0 ? `${formatInteger(Math.round((part / whole) * 100))} %` : '—')

export function TerrainSection({ terrain, cover }: { terrain?: TerrainData; cover?: CoverData }) {
  const totalKm2 = terrain?.slopeClasses.reduce((s, c) => s + c.km2, 0) ?? cover?.classes.reduce((s, c) => s + c.km2, 0) ?? 0
  return (
    <div className="grid items-start gap-6 lg:grid-cols-2">
      {terrain && (
        <Panel title="Terreno">
          <Figures
            items={[
              { label: 'Elevación mínima', value: `${formatInteger(terrain.elevationM.min)} m` },
              { label: 'Mediana', value: `${formatInteger(terrain.elevationM.median)} m` },
              { label: 'Máxima', value: `${formatInteger(terrain.elevationM.max)} m` },
              { label: 'Pendiente mediana', value: `${one.format(terrain.slopeMedianDeg)}°` },
            ]}
          />
          <Table
            head={['Pendiente', 'km²', 'Del área']}
            numeric={[false, true, true]}
            rows={terrain.slopeClasses.map((c) => [c.label, two.format(c.km2), share(c.km2, totalKm2)])}
          />
        </Panel>
      )}
      {cover && (
        <Panel title="Cobertura de suelo">
          <Table
            head={['Clase', 'km²', 'Del área']}
            numeric={[false, true, true]}
            rows={[...cover.classes]
              .sort((a, b) => b.km2 - a.km2)
              .map((c) => {
                const entry = COVER_CLASSES.find((k) => k.value === c.code)!
                return [
                  <span key="c" className="flex items-center gap-2">
                    <span className="h-3 w-3 shrink-0 rounded-sm border border-line" style={{ background: entry.color }} aria-hidden="true" />
                    {entry.label}
                  </span>,
                  two.format(c.km2),
                  share(c.km2, totalKm2),
                ]
              })}
          />
        </Panel>
      )}
    </div>
  )
}

export function ClimateSection({ precip, temp, history }: { precip?: MonthlySeries; temp?: MonthlySeries; history?: ClimateHistoryData }) {
  const totalMm = precip?.months.reduce((s, m) => s + m.value, 0) ?? 0
  return (
    <div className="flex flex-col gap-6">
      {(precip || temp) && (
        <div className="grid items-start gap-6 lg:grid-cols-2">
          {precip && (
            <Panel title="Precipitación mensual">
              <p className="num -mt-2 text-sm text-muted">
                {formatInteger(Math.round(totalMm))} mm en {precip.months.length} meses
              </p>
              <MonthlyChart series={precip} kind="bars" label="Precipitación mensual en mm" color="var(--color-accent)" />
            </Panel>
          )}
          {temp && (
            <Panel title="Temperatura media mensual">
              <p className="num -mt-2 text-sm text-muted">En °C</p>
              <MonthlyChart series={temp} kind="line" label="Temperatura media mensual en °C" color="var(--color-ink)" />
            </Panel>
          )}
        </div>
      )}
      {history && (
        <Panel title="Clima histórico, 1981 a hoy">
          <Figures
            items={[
              { label: 'Lluvia normal 1991–2020', value: `${formatInteger(history.normalAnnualMm)} mm`, note: 'al año' },
              {
                label: 'Tendencia de la lluvia',
                value: `${signed.format(history.annualTrendMmPerDecade)} mm`,
                note: `por década (Mann-Kendall p = ${two.format(history.trendPValue)})`,
              },
              {
                label: 'Máxima diaria',
                value: `${formatInteger(history.maxDaily.mm)} mm`,
                note: `el ${formatDate(history.maxDaily.date)}, retorno de ${formatReturnPeriod(history.maxDaily.returnYears)}`,
              },
              ...(history.meanTempC === undefined
                ? []
                : [
                    {
                      label: 'Temperatura media',
                      value: `${one.format(history.meanTempC)} °C`,
                      note: `${signed.format(history.tempTrendCPerDecade ?? 0)} °C por década; ${one.format(history.frostDaysPerYear ?? 0)} heladas al año`,
                    },
                  ]),
            ]}
          />
          <div className="max-w-md">
            <Table
              head={['Período de retorno', 'Lluvia en un día']}
              numeric={[false, true]}
              rows={history.returnPeriods.map((r) => [`${r.years} años`, `${formatInteger(r.mm)} mm`])}
            />
          </div>
          <p className="text-xs text-muted">Los períodos de retorno con menos de 30 años de registro son extrapolaciones.</p>
        </Panel>
      )}
    </div>
  )
}

export function EventsSection({ floods, scars, burns }: { floods?: FloodData; scars?: SeasonData; burns?: SeasonData }) {
  const seasons = scars?.seasons ?? burns?.seasons ?? []
  return (
    <div className="grid items-start gap-6 lg:grid-cols-2">
      {floods && (
        <Panel title="Inundaciones">
          <p className="num -mt-2 text-sm text-muted">
            {floods.events.length === 0
              ? `Ninguna detectada en ${formatInteger(floods.radarPasses)} pasadas de radar.`
              : `${floods.events.length} ${floods.events.length === 1 ? 'detectada' : 'detectadas'} en ${formatInteger(floods.radarPasses)} pasadas de radar.`}
          </p>
          {floods.events.length > 0 && (
            <Table
              head={['Fecha', 'Agua anómala', 'Altura sobre el río']}
              numeric={[false, true, true]}
              rows={floods.events.map((e) => [formatDate(e.date), `${two.format(e.km2)} km²`, `${one.format(e.heightAboveRiverM)} m`])}
            />
          )}
        </Panel>
      )}
      {(scars || burns) && (
        <Panel title="Aluviones e incendios por temporada">
          <p className="-mt-2 text-sm text-muted">Cambio entre temporadas secas (enero a marzo) consecutivas.</p>
          <Table
            head={['Temporada', 'Cicatrices', 'Quemado']}
            numeric={[false, true, true]}
            rows={seasons.map((s, i) => [
              `${s.from}–${s.to}`,
              scars ? `${one.format(scars.seasons[i].ha)} ha` : '—',
              burns ? `${one.format(burns.seasons[i].ha)} ha` : '—',
            ])}
          />
        </Panel>
      )}
    </div>
  )
}
