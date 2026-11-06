import { NavArrowDown } from 'iconoir-react'
import { Link } from 'react-router-dom'
import { LinkButton } from '../components/ui/Button'
import { isMockData } from '../services'

interface FaqItem {
  question: string
  answer: string
}

const FAQ_ITEMS: FaqItem[] = [
  {
    question: '¿Qué entrega una consulta?',
    answer:
      'Según los servicios que elijas: la imagen Sentinel-2 más reciente en color real y el NDVI; la elevación, la pendiente y la cobertura de suelo; la temperatura y la lluvia del período y el clima histórico desde 1981; y las inundaciones, aluviones e incendios detectados por satélite en los años que pidas. Cada capa trae su fecha y su fuente, y todo se descarga en PDF, PNG y CSV.',
  },
  {
    question: '¿Qué área puedo consultar?',
    answer:
      'Cualquier área de Chile continental, desde Arica a Puerto Williams, con su mar costero; no incluye Rapa Nui ni Juan Fernández. Hasta 25 km² con una cuenta normal y hasta 81 km² con una avanzada. La dibujas como polígono o rectángulo, o ingresas sus coordenadas.',
  },
  {
    question: '¿Cuánto cuesta?',
    answer:
      'Funciona con créditos prepagados. Al crear la cuenta compras 100 créditos por $13.000. El clima cuesta 10 créditos, el terreno 20, las imágenes 30, los eventos 50 y el informe completo 80, hasta 25 km²; entre 25 y 81 km², el doble. Los créditos no vencen y solo se cobra lo que se entrega.',
  },
  {
    question: '¿Cuánto demora?',
    answer:
      'Las imágenes, el terreno y el clima del período llegan en segundos. El análisis histórico (inundaciones, aluviones, incendios y clima desde 1981) recorre años de imágenes y tarda hasta 10 minutos; la consulta te avisa cuando termina.',
  },
  {
    question: '¿De dónde vienen los datos?',
    answer:
      'De colecciones abiertas: Sentinel-2 y Sentinel-1 del programa Copernicus, el modelo de elevación Copernicus DEM, ESA WorldCover, el agua histórica de JRC y el reanálisis ERA5-Land vía Open-Meteo, con NASA POWER como respaldo. Los incendios se contrastan con los registros de CONAF. El buscador de lugares usa los mapas vectoriales de regiones, provincias, comunas y masas lacustres de la Biblioteca del Congreso Nacional.',
  },
  {
    question: '¿Puede predecir una inundación o un incendio?',
    answer:
      'No. Es una evaluación preliminar: describe lo que ocurrió y cómo es el área, sin calcular probabilidades. Tampoco reemplaza un estudio firmado ni sirve para diseñar obras; para eso se usan estaciones de la DGA o la DMC.',
  },
  {
    question: '¿Qué pasa si una parte no se puede entregar?',
    answer:
      'Si una fuente no tiene datos para tus fechas, por ejemplo por nubes en todas las escenas, ese producto queda como no disponible y sus créditos vuelven a tu saldo. Si alguien consultó la misma área en las últimas 24 horas, se entrega desde la caché al mismo precio.',
  },
  {
    question: '¿Cuánto tiempo se guardan mis resultados?',
    answer:
      'Los mapas, los archivos y el reporte PDF, 24 horas desde que termina la consulta: descárgalos en ese plazo. Las cifras y tablas quedan siempre en tu historial, y una consulta vencida se puede repetir para tener de nuevo sus mapas.',
  },
  {
    question: '¿Sirve para una organización?',
    answer:
      'Sí. Una cuenta de organización compra créditos para una bolsa común, los reparte entre su equipo y fija un tope mensual por persona. Se registra con su RUT y paga por transferencia.',
  },
  {
    question: '¿Esta versión usa datos reales?',
    answer:
      isMockData
        ? 'Esta copia de la aplicación funciona con datos de ejemplo: los resultados se generan en el navegador y no describen el área real, y los pagos son simulados; cada pantalla lo indica. La versión publicada calcula con datos reales. Las imágenes de la portada sí son resultados reales del procesamiento para San José de Maipo.'
        : 'Sí. Las imágenes, el terreno, el clima y los eventos se calculan en el momento de tu consulta con datos satelitales y climáticos reales: Copernicus Sentinel-1 y Sentinel-2, Copernicus DEM, ESA WorldCover, JRC y ERA5-Land. Es la versión prototipo de un Proyecto de Título, así que los pagos todavía son simulados: no se cobra dinero real y la pantalla de pago lo indica.',
  },
]

export function FaqPage() {
  return (
    <div className="mx-auto flex w-full max-w-[1240px] flex-1 flex-col gap-12 px-5 py-14 sm:px-8 lg:grid lg:grid-cols-[5fr_7fr] lg:gap-14">
      <title>Preguntas frecuentes · GeoClick!</title>
      <div className="flex flex-col gap-5 lg:sticky lg:top-10 lg:self-start">
        <h1 className="text-[clamp(2.25rem,4vw,3.5rem)] font-semibold leading-[1.02] tracking-[-0.03em] text-ink">Preguntas frecuentes</h1>
        <p className="max-w-md text-lg leading-relaxed text-ink">
          Qué entrega GeoClick!, cuánto cuesta y qué no hace. Lo demás está en las{' '}
          <Link to="/politicas-de-uso" className="font-medium underline decoration-control underline-offset-4 hover:decoration-ink">
            políticas de uso
          </Link>
          .
        </p>
        <div>
          <LinkButton to="/crear-cuenta">Crear cuenta</LinkButton>
        </div>
      </div>

      <div className="flex flex-col gap-2">
        {FAQ_ITEMS.map(({ question, answer }) => (
          <details key={question} className="group rounded-lg px-5 py-4 open:bg-raised">
            <summary className="flex cursor-pointer list-none items-start justify-between gap-4 text-lg font-medium text-ink marker:content-none">
              {question}
              <NavArrowDown width={20} height={20} className="mt-1 shrink-0 text-muted transition-transform group-open:rotate-180" aria-hidden="true" />
            </summary>
            <p className="pt-3 text-base leading-relaxed text-ink">{answer}</p>
          </details>
        ))}
      </div>
    </div>
  )
}
