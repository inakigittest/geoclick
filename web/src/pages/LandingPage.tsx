import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { AreaDemo } from '../components/landing/AreaDemo'
import { ServicePicker } from '../components/query/ServicePicker'
import { LinkButton } from '../components/ui/Button'
import { quoteRequest } from '../domain/effort'
import { CREDIT_PACKAGES, SERVICES } from '../domain/pricing'
import type { ServiceCode } from '../domain/types'
import { useReveal } from '../hooks/useReveal'
import { lastYears, todayIso } from '../utils/dates'
import { formatClp, formatCredits, formatInteger } from '../utils/format'

const SIGNUP_PRICE = formatClp(CREDIT_PACKAGES.find((pkg) => pkg.id === 'x')!.priceClp)
/** The single packages' price per credit (Tabla 10 note: $130). */
const CLP_PER_CREDIT = 130

/** The page's rhythm: one grid, equal outer margins, large gaps between sections. */
function Section({ children, className = '', label }: { children: ReactNode; className?: string; label: string }) {
  const ref = useReveal<HTMLElement>()
  return (
    <section ref={ref} aria-label={label} className={`mx-auto w-full max-w-[1240px] px-5 sm:px-8 ${className}`}>
      {children}
    </section>
  )
}

const h2 = 'text-[clamp(2rem,3.6vw,3.25rem)] font-semibold leading-[1.02] tracking-[-0.025em] text-ink'
const lead = 'max-w-[34rem] text-lg leading-relaxed text-ink'
const link = 'font-medium text-ink underline decoration-control underline-offset-4 hover:decoration-ink'

/** Real outputs of the San José de Maipo report, 264 km², 2019-01-01 to 2026-10-15. */
const CASE_FIGURES: { label: string; value: string }[] = [
  { label: 'Elevación', value: '802 a 2.838 m' },
  { label: 'Pendiente mediana', value: '26,7°' },
  { label: 'Pasadas de radar revisadas', value: '347, sin inundaciones' },
  { label: 'Cicatrices de aluvión o remoción', value: '173,3 ha' },
  { label: 'Áreas quemadas', value: '99,4 ha' },
  { label: 'Lluvia normal 1991–2020', value: '686 mm al año, −67 mm por década' },
]

const LIMITS = [
  ['No predice', 'Describe lo que ocurrió y cómo es el área. No calcula probabilidades de inundación, aluvión ni incendio.'],
  ['No reemplaza un estudio firmado', 'El reanálisis climático tiene celdas de 10 a 25 km y subestima los extremos locales: no sirve para diseñar obras.'],
  ['No ve bajo tierra', 'No informa geología, suelos ni obras de defensa.'],
  ['Cubre Chile continental', 'Áreas de hasta 81 km², desde Arica a Puerto Williams, con su mar costero. Sin Rapa Nui ni Juan Fernández.'],
] as const

export function LandingPage() {
  const [areaKm2, setAreaKm2] = useState(18)
  const [services, setServices] = useState<ServiceCode[]>(['IMAGENES', 'TERRENO'])
  const [period] = useState(() => lastYears(8, todayIso()))
  const pricing = { areaKm2, ...period }
  const total = services.length ? quoteRequest({ ...pricing, services }).totalCredits : 0

  return (
    <div className="flex flex-col gap-[clamp(6rem,12vw,10rem)] pb-[clamp(6rem,12vw,10rem)]">
      <title>GeoClick! · Lo que pasó en tu terreno</title>

      <Section label="Inicio" className="pt-10 sm:pt-14">
        <div className="grid items-start gap-10 lg:grid-cols-[5fr_7fr] lg:gap-14">
          <div className="flex flex-col gap-8 lg:pt-6">
            <h1 data-reveal className="max-w-[11ch] text-[clamp(2.75rem,5.4vw,5rem)] font-semibold leading-[0.98] tracking-[-0.035em] text-ink">
              Lo que pasó en tu terreno
            </h1>
            <p data-reveal className={lead}>
              Dibuja un área en el mapa y recibe la imagen satelital, el terreno, el clima y las inundaciones, aluviones e incendios de los
              últimos años, cada capa con su fecha y su fuente. Sin saber SIG.
            </p>
            <div data-reveal className="flex flex-wrap items-center gap-x-6 gap-y-3">
              <LinkButton to="/crear-cuenta" size="lg">
                Crear cuenta
              </LinkButton>
              <span className="text-sm text-muted">100 créditos por {SIGNUP_PRICE}, que no vencen</span>
            </div>
          </div>
          <div data-reveal>
            <AreaDemo areaKm2={areaKm2} onAreaChange={setAreaKm2} />
          </div>
        </div>
      </Section>

      <Section label="Precio">
        <div className="grid items-start gap-10 lg:grid-cols-[5fr_7fr] lg:gap-14">
          <div className="flex flex-col gap-6">
            <h2 data-reveal className={h2}>
              El precio, antes de consultar
            </h2>
            <p data-reveal className={lead}>
              Cada servicio dice cuánto cuesta para el área que dibujaste. Entre 25 y 81 km² cuesta el doble, y si algo no se entrega, esos
              créditos vuelven.
            </p>
          </div>
          <div data-reveal data-ui className="w-full rounded-lg border border-line bg-surface p-5 sm:p-6">
            <ServicePicker selected={services} onChange={setServices} pricing={pricing} />
            <p className="mt-4 flex items-baseline justify-between gap-4 border-t border-line pt-4">
              <span className="text-sm text-muted">Total para {formatInteger(Math.round(areaKm2 * 10) / 10)} km²</span>
              <span className="num text-right">
                <span className="block text-[28px] font-medium leading-none text-ink">{formatCredits(total)}</span>
                <span className="text-[13px] text-muted">{formatClp(total * CLP_PER_CREDIT)} con el paquete x</span>
              </span>
            </p>
          </div>
        </div>
      </Section>

      <Section label="Capas">
        <div className="flex flex-col gap-10">
          <div className="grid items-end gap-6 lg:grid-cols-[7fr_5fr] lg:gap-14">
            <h2 data-reveal className={`${h2} max-w-[14ch]`}>
              Cada capa, con su fecha
            </h2>
            <p data-reveal className={lead}>
              Sentinel-2, Sentinel-1, Copernicus DEM, ESA WorldCover y ERA5-Land, leídos solo sobre tu área. Cada capa dice de cuándo es y
              de dónde viene, y se descarga en PDF, PNG y CSV.
            </p>
          </div>
          <div className="grid items-start gap-6 md:grid-cols-[7fr_5fr]">
            <figure data-reveal className="flex flex-col gap-2">
              <img
                src="/portada/sanjose-cobertura.webp"
                alt="Mapa de cobertura de suelo de San José de Maipo: pastizal y matorral en las laderas, bosque a lo largo del río Maipo y el pueblo en el fondo del valle."
                className="aspect-square w-full object-cover"
                width={769}
                height={766}
                loading="lazy"
              />
              <figcaption className="text-sm text-muted">Cobertura de suelo · ESA WorldCover · 2021 · 10 m</figcaption>
            </figure>
            <div className="flex flex-col gap-6 md:pt-24">
              <figure data-reveal className="flex flex-col gap-2">
                <img
                  src="/portada/sanjose-ndvi-2019.webp"
                  alt="NDVI de San José de Maipo en la temporada 2019: verde intenso en las quebradas y el valle, claro en las laderas secas."
                  className="aspect-square w-full object-cover"
                  width={752}
                  height={749}
                  loading="lazy"
                />
                <figcaption className="text-sm text-muted">NDVI · Sentinel-2 L2A · temporada 2019</figcaption>
              </figure>
              <figure data-reveal className="flex flex-col gap-2">
                <img
                  src="/portada/sanjose-elevacion.webp"
                  alt="Elevación de San José de Maipo, de 802 metros en el río Maipo a 2.838 metros en las cumbres."
                  className="aspect-[16/9] w-full object-cover"
                  width={761}
                  height={759}
                  loading="lazy"
                />
                <figcaption className="text-sm text-muted">Elevación · Copernicus DEM GLO-30 · 30 m</figcaption>
              </figure>
            </div>
          </div>
        </div>
      </Section>

      <Section label="Caso real">
        <div className="grid items-start gap-10 lg:grid-cols-[7fr_5fr] lg:gap-14">
          <figure data-reveal className="flex flex-col gap-2 lg:order-2">
            <img
              src="/portada/sanjose-cicatrices.webp"
              alt="Cicatrices de aluvión y remoción detectadas en San José de Maipo por temporada, de 2020 a 2026, sobre la imagen satelital: la mayoría en las laderas al este del valle."
              className="aspect-square w-full object-cover"
              width={834}
              height={831}
              loading="lazy"
            />
            <figcaption className="text-sm text-muted">Cicatrices por temporada, 2020 a 2026 · Sentinel-2 y Copernicus DEM</figcaption>
          </figure>
          <div className="flex flex-col gap-8 lg:order-1">
            <h2 data-reveal className={h2}>
              Un caso real: San José de Maipo
            </h2>
            <p data-reveal className={lead}>
              Cajón del Maipo, Región Metropolitana, de 2019 a 2026. Son 264 km², más de tres veces el tope de una cuenta, para probar el método en la cordillera. Esto entregó, en un reporte de 17 páginas:
            </p>
            <dl data-reveal className="grid grid-cols-1 gap-x-8 gap-y-7 sm:grid-cols-2">
              {CASE_FIGURES.map((figure) => (
                <div key={figure.label} className="flex flex-col gap-1">
                  <dt className="text-sm text-muted">{figure.label}</dt>
                  <dd className="num text-2xl text-ink">{figure.value}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </Section>

      <Section label="Créditos">
        <div className="grid items-start gap-10 lg:grid-cols-[7fr_5fr] lg:gap-14">
          <div className="flex flex-col gap-6 lg:order-2">
            <h2 data-reveal className={h2}>
              Créditos que no vencen
            </h2>
            <p data-reveal className={lead}>
              Al crear la cuenta compras el paquete x: 100 créditos por {SIGNUP_PRICE}. Después recargas cuando quieras. Para
              departamentos, laboratorios y estudiantes hay planes mensuales a $30 por crédito.
            </p>
            <p data-reveal>
              <LinkButton to="/crear-cuenta">Crear cuenta</LinkButton>
            </p>
          </div>
          <div data-reveal data-ui className="overflow-x-auto rounded-lg border border-line bg-surface p-5 sm:p-6 lg:order-1">
            <table className="w-full text-sm">
              <caption className="pb-3 text-left text-base font-medium text-ink">Créditos por servicio</caption>
              <thead>
                <tr className="text-xs text-muted">
                  <th scope="col" className="pb-2 pr-4 text-left font-normal">Servicio</th>
                  <th scope="col" className="pb-2 pr-4 text-right font-normal">Hasta 25 km²</th>
                  <th scope="col" className="pb-2 text-right font-normal">De 25 a 81 km²</th>
                </tr>
              </thead>
              <tbody>
                {(['CLIMA', 'TERRENO', 'IMAGENES', 'EVENTOS', 'INFORME'] as ServiceCode[]).map((service) => (
                  <tr key={service} className="border-t border-rule">
                    <td className="py-2.5 pr-4 text-ink">{SERVICES[service].label}</td>
                    <td className="num py-2.5 pr-4 text-right text-ink">{SERVICES[service].catalogCredits}</td>
                    <td className="num py-2.5 text-right text-ink">{SERVICES[service].catalogCredits * 2}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-3 text-[13px] text-muted">
              Eventos, con 8 años de historia; un período más corto cuesta menos. Solo se cobra lo que se entrega.
            </p>
          </div>
        </div>
      </Section>

      <section aria-label="Límites" className="bg-ink py-[clamp(5rem,10vw,8rem)] text-white">
        <LimitsContent />
      </section>

      <Section label="Empezar" className="flex flex-col items-start gap-8">
        <h2 data-reveal className="max-w-[12ch] text-[clamp(2.75rem,5.4vw,5rem)] font-semibold leading-[0.98] tracking-[-0.035em] text-ink">
          Dibuja tu primera área
        </h2>
        <p data-reveal className={lead}>
          En menos de dos minutos, sin instalar nada. ¿Ya tienes cuenta?{' '}
          <Link to="/ingresar" className={link}>
            Ingresa
          </Link>
          .
        </p>
        <div data-reveal>
          <LinkButton to="/crear-cuenta" size="lg">
            Crear cuenta
          </LinkButton>
        </div>
        <p className="text-xs text-muted">
          Imágenes: procesamiento de GeoClick! sobre datos Copernicus Sentinel-2 (ESA, 2019–2026), Copernicus DEM GLO-30 y ESA WorldCover
          2021, para San José de Maipo.
        </p>
      </Section>
    </div>
  )
}

function LimitsContent() {
  const ref = useReveal<HTMLDivElement>()
  return (
    <div ref={ref} className="mx-auto grid w-full max-w-[1240px] gap-12 px-5 sm:px-8 lg:grid-cols-[5fr_7fr] lg:gap-14">
      <h2 data-reveal className="self-start text-[clamp(2rem,3.6vw,3.25rem)] font-semibold leading-[1.02] tracking-[-0.025em]">
        Lo que no hace
      </h2>
      <dl className="grid gap-x-10 gap-y-8 sm:grid-cols-2">
        {LIMITS.map(([title, body]) => (
          <div key={title} data-reveal className="flex flex-col gap-2">
            <dt className="text-lg font-medium">{title}</dt>
            <dd className="text-base leading-relaxed text-white/80">{body}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}
