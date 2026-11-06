import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { CoordinateBoundsForm } from '../components/map/CoordinateBoundsForm'
import { LocationSearch } from '../components/map/LocationSearch'
import { MapControls } from '../components/map/MapControls'
import { MapSidebar } from '../components/map/MapSidebar'
import { MapView, type DrawShape, type MapViewHandle } from '../components/map/MapView'
import { compareWindow, type CompareChoice } from '../components/query/compare'
import { ComparePicker } from '../components/query/ComparePicker'
import { queryRejectionMessage } from '../components/query/issueMessages'
import { PeriodPicker, type Period } from '../components/query/PeriodPicker'
import { QuoteSummary } from '../components/query/QuoteSummary'
import { ServicePicker } from '../components/query/ServicePicker'
import { validateArea } from '../domain/areaValidation'
import { unavailableServices } from '../domain/catalog'
import { checkBalance, quoteRequest, validateRequest } from '../domain/effort'
import type { QueryRequest, ServiceCode } from '../domain/types'
import { useSelectedArea } from '../hooks/useSelectedArea'
import { useSession } from '../hooks/useSession'
import { QueryRejectedError, RequestRejectedError } from '../services/contracts'
import type { GeographicArea, GeographicCoordinates, NamedLocation } from '../types/geography'
import { buildArea, toGeoJsonPolygon } from '../utils/area'
import { lastYears, todayIso, yearsBefore } from '../utils/dates'

const DEFAULT_PERIOD_YEARS = 8

export function ExplorerPage() {
  const navigate = useNavigate()
  const { backend, profile, balance, refresh } = useSession()
  const { selectedArea, setSelectedArea } = useSelectedArea()
  const [drawShape, setDrawShape] = useState<DrawShape | null>(null)
  const [coordinateMode, setCoordinateMode] = useState(false)
  // «Repetir consulta» (Resultado, step 6.6) brings the request; the area comes in the selected-area context.
  const repeat = (useLocation().state as { repeat?: QueryRequest } | null)?.repeat
  const [services, setServices] = useState<ServiceCode[]>(() => repeat?.services ?? [])
  const [today] = useState(todayIso)
  const [period, setPeriod] = useState<Period>(() =>
    repeat ? { preset: 'otro', dateFrom: repeat.dateFrom, dateTo: repeat.dateTo } : { preset: '8', ...lastYears(DEFAULT_PERIOD_YEARS, today) },
  )
  const [compare, setCompare] = useState<CompareChoice>(() =>
    repeat?.compare ? { enabled: true, preset: 'otra', date: repeat.compare.dateTo } : { enabled: false, preset: '3', date: yearsBefore(today, 3) },
  )
  const [unavailable, setUnavailable] = useState<ServiceCode[]>([])
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const mapRef = useRef<MapViewHandle>(null)
  const userType = profile?.userType ?? 'normal'

  // CU-09 step 4: what can be asked follows the catalog.
  useEffect(() => {
    let cancelled = false
    backend.catalog.list().then(({ products }) => {
      if (cancelled) return
      const closed = unavailableServices(products)
      setUnavailable(closed)
      setServices((current) => current.filter((service) => !closed.includes(service)))
    })
    return () => {
      cancelled = true
    }
  }, [backend])

  // A repeated query opens framed on its area.
  useEffect(() => {
    if (repeat && selectedArea) mapRef.current?.fitToArea(selectedArea)
    // Only on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const check = useMemo(
    () => (selectedArea ? validateArea(toGeoJsonPolygon(selectedArea.vertices), userType) : null),
    [selectedArea, userType],
  )

  // The comparison rides on the images; without them the choice is kept but not sent.
  const withImages = services.includes('IMAGENES') || services.includes('INFORME')
  const request: QueryRequest | null = check
    ? {
        areaKm2: check.areaKm2,
        dateFrom: period.dateFrom,
        dateTo: period.dateTo,
        services,
        ...(withImages && compare.enabled && { compare: compareWindow(compare, period.dateTo) }),
      }
    : null
  const quote = request && services.length > 0 ? quoteRequest(request) : null
  const requestIssues = request && services.length > 0 ? validateRequest(request, userType) : []
  const monthly = profile?.monthlyCap ? { cap: profile.monthlyCap, usedThisMonth: profile.creditsThisMonth } : undefined
  const balanceCheck = quote && balance !== null ? checkBalance(quote.totalCredits, balance, monthly) : null

  function handleLocationSelect(location: NamedLocation) {
    mapRef.current?.fitToPlace(location.bounds)
  }

  function handleLocate() {
    if (!navigator.geolocation) return
    navigator.geolocation.getCurrentPosition((position) => {
      mapRef.current?.flyTo({ lat: position.coords.latitude, lng: position.coords.longitude }, 14)
    })
  }

  function handleToggleDraw(shape: DrawShape) {
    setDrawShape((current) => (current === shape ? null : shape))
    setCoordinateMode(false)
  }

  function handleAreaDrawn(shape: DrawShape, vertices: GeographicCoordinates[]) {
    setSelectedArea(buildArea(shape, vertices))
    setDrawShape(null)
  }

  function handleAreaEdited(vertices: GeographicCoordinates[]) {
    // A dragged rectangle corner no longer has right angles.
    setSelectedArea(buildArea('polygon', vertices))
  }

  function handleCoordinateSubmit(area: GeographicArea) {
    setSelectedArea(area)
    setCoordinateMode(false)
    mapRef.current?.fitToArea(area)
  }

  async function handleSubmit() {
    if (!selectedArea || !request) return
    setSubmitting(true)
    setSubmitError(null)
    try {
      const query = await backend.queries.createQuery({ area: toGeoJsonPolygon(selectedArea.vertices), request })
      await refresh()
      navigate(`/consultas/${query.id}`)
    } catch (error) {
      setSubmitError(
        error instanceof QueryRejectedError
          ? queryRejectionMessage(error.rejection)
          : error instanceof RequestRejectedError
            ? error.message
            : 'No se pudo crear la consulta. Intenta de nuevo en un momento.',
      )
      setSubmitting(false)
    }
  }

  return (
    // From md up the page fits the sheet and only the side panel scrolls; on a phone the page scrolls.
    <div className="flex flex-1 flex-col md:min-h-0">
      <title>Nueva consulta · GeoClick!</title>
      <h1 className="px-4 pt-4 text-[22px] font-semibold text-ink">Nueva consulta</h1>
      <div className="flex flex-col gap-3 border-b border-line bg-surface p-4 xl:flex-row xl:items-center xl:justify-between">
        <LocationSearch onSelect={handleLocationSelect} />
        <MapControls
          drawShape={drawShape}
          onToggleDraw={handleToggleDraw}
          coordinateMode={coordinateMode}
          onToggleCoordinates={() => {
            setCoordinateMode((prev) => !prev)
            setDrawShape(null)
          }}
          onClear={() => setSelectedArea(null)}
          onLocate={handleLocate}
          hasArea={selectedArea !== null}
        />
      </div>

      {coordinateMode && (
        <CoordinateBoundsForm onSubmit={handleCoordinateSubmit} onCancel={() => setCoordinateMode(false)} />
      )}

      <div className="flex flex-1 flex-col md:min-h-0 md:flex-row">
        <div className="relative min-h-[420px] flex-1 md:min-h-0">
          <MapView
            ref={mapRef}
            selectedArea={selectedArea}
            areaInvalid={check !== null && check.issues.length > 0}
            drawShape={drawShape}
            onAreaDrawn={handleAreaDrawn}
            onAreaEdited={handleAreaEdited}
            onDrawCancel={() => setDrawShape(null)}
          />
        </div>
        <MapSidebar
          selectedArea={selectedArea}
          check={check}
          userType={userType}
          drawing={drawShape !== null}
          choices={
            request && (
              <>
                <ServicePicker selected={services} onChange={setServices} pricing={request} unavailable={unavailable} />
                <PeriodPicker period={period} today={today} onChange={setPeriod} />
                {withImages && <ComparePicker choice={compare} mainDateTo={period.dateTo} onChange={setCompare} />}
              </>
            )
          }
          summary={
            <QuoteSummary
              quote={quote}
              comparison={request?.compare}
              requestIssues={requestIssues}
              balanceCheck={balanceCheck}
              submitting={submitting}
              submitError={submitError}
              onSubmit={handleSubmit}
            />
          }
        />
      </div>
    </div>
  )
}
