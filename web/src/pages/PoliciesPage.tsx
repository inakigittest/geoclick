import {
  DatabaseWarning,
  Lock,
  RefreshDouble,
  ShieldCheck,
  WarningTriangle,
} from 'iconoir-react'
import type { ComponentType, ReactNode, SVGProps } from 'react'

interface PolicySection {
  icon: ComponentType<SVGProps<SVGSVGElement>>
  title: string
  content: ReactNode
}

const SECTIONS: PolicySection[] = [
  {
    icon: ShieldCheck,
    title: 'Naturaleza del proyecto',
    content: (
      <p>
        GeoClick es un proyecto de título en desarrollo. Esta interfaz corresponde a un prototipo
        de frontend y no representa un producto comercial ni un servicio en producción.
      </p>
    ),
  },
  {
    icon: DatabaseWarning,
    title: 'Datos simulados',
    content: (
      <p>
        Todos los indicadores ambientales y geográficos mostrados en los resultados (elevación,
        temperatura, precipitación, humedad, imágenes satelitales, entre otros) son generados
        localmente con fines de demostración. Ninguno proviene de una fuente real todavía.
      </p>
    ),
  },
  {
    icon: WarningTriangle,
    title: 'Uso previsto y limitaciones',
    content: (
      <p>
        GeoClick está pensado para el análisis preliminar de áreas de hasta aproximadamente 1
        hectárea. Mientras el backend no esté conectado a fuentes reales, ningún resultado debe
        usarse para tomar decisiones productivas, legales, agrícolas o de inversión.
      </p>
    ),
  },
  {
    icon: Lock,
    title: 'Privacidad',
    content: (
      <p>
        La aplicación no requiere cuentas ni almacena información personal. Si utilizas la opción
        «Mi ubicación», tus coordenadas se usan únicamente en tu navegador para centrar el mapa y
        no se envían a ningún servidor.
      </p>
    ),
  },
  {
    icon: RefreshDouble,
    title: 'Cambios futuros',
    content: (
      <p>
        Estas políticas se actualizarán cuando se incorpore un backend real, fuentes de datos
        externas y, eventualmente, cuentas de usuario. Cualquier cambio relevante se reflejará en
        esta página.
      </p>
    ),
  },
]

export function PoliciesPage() {
  return (
    <div className="mx-auto w-full max-w-3xl flex-1 p-4 sm:p-6 lg:p-8">
      <h1 className="text-2xl font-semibold text-ink">Políticas de uso</h1>
      <p className="mt-2 text-sm text-slate-500">
        Cómo interpretar y usar responsablemente la información que muestra GeoClick mientras está
        en desarrollo.
      </p>

      <div className="mt-8 flex flex-col gap-6">
        {SECTIONS.map(({ icon: Icon, title, content }) => (
          <section key={title} className="rounded-md border border-slate-200 bg-white p-5">
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 items-center justify-center rounded-md bg-brand-light text-brand-dark">
                <Icon width={20} height={20} />
              </span>
              <h2 className="font-semibold text-ink">{title}</h2>
            </div>
            <div className="mt-3 text-sm leading-relaxed text-slate-600">{content}</div>
          </section>
        ))}
      </div>
    </div>
  )
}
