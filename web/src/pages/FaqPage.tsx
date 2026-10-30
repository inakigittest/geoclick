import { NavArrowDown } from 'iconoir-react'
import { LinkButton } from '../components/ui/Button'

interface FaqItem {
  question: string
  answer: string
}

const FAQ_ITEMS: FaqItem[] = [
  {
    question: '¿GeoClick usa datos ambientales reales?',
    answer:
      'Todavía no. Los valores de elevación, temperatura, precipitación, humedad e imagen satelital que se muestran en los resultados son simulados y están claramente marcados como tales.',
  },
  {
    question: '¿Cuál es el área máxima que puedo analizar?',
    answer:
      'GeoClick está pensado para áreas de hasta aproximadamente 1 hectárea. Por ahora es solo una referencia visual en el panel de información, no un límite bloqueante.',
  },
  {
    question: '¿De qué formas puedo definir el área de interés?',
    answer:
      'De dos formas: dibujando un rectángulo directamente sobre el mapa, o ingresando manualmente los límites norte, sur, este y oeste en el panel de coordenadas.',
  },
  {
    question: '¿GeoClick tiene costo?',
    answer:
      'No. Es un proyecto de título en desarrollo, sin cuentas de usuario ni cobros de ningún tipo.',
  },
  {
    question: '¿Cuándo tendrá datos reales?',
    answer:
      'Se está desarrollando por separado un backend en Python con FastAPI que conectará fuentes geográficas y ambientales reales. Esta interfaz ya está preparada para consumir esa API más adelante.',
  },
  {
    question: '¿Puedo usar los resultados actuales para tomar decisiones agrícolas o de negocio?',
    answer:
      'No todavía. Mientras los datos sean simulados, los resultados solo deben usarse para explorar la interfaz. Revisa las Políticas de uso para más detalle.',
  },
]

export function FaqPage() {
  return (
    <div className="mx-auto w-full max-w-3xl flex-1 p-4 sm:p-6 lg:p-8">
      <h1 className="text-2xl font-semibold text-ink">Preguntas frecuentes</h1>
      <p className="mt-2 text-sm text-slate-500">
        Respuestas rápidas sobre qué es GeoClick y qué esperar de esta versión.
      </p>

      <div className="mt-8 flex flex-col gap-3">
        {FAQ_ITEMS.map(({ question, answer }) => (
          <details
            key={question}
            className="group rounded-md border border-slate-200 bg-white open:border-brand"
          >
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 font-medium text-ink marker:content-none">
              {question}
              <NavArrowDown
                width={18}
                height={18}
                className="shrink-0 text-slate-400 transition-transform group-open:rotate-180 group-open:text-brand"
              />
            </summary>
            <p className="px-5 pb-4 text-sm leading-relaxed text-slate-600">{answer}</p>
          </details>
        ))}
      </div>

      <div className="mt-10 flex flex-col items-start gap-3 rounded-md border border-slate-200 bg-brand-light p-5 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-ink">¿Listo para probar GeoClick con tu propia área?</p>
        <LinkButton to="/consultar">Explorar mapa</LinkButton>
      </div>
    </div>
  )
}
