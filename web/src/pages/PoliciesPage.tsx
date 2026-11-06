import type { ReactNode } from 'react'
import { isMockData } from '../services'

interface PolicySection {
  title: string
  content: ReactNode
}

const SECTIONS: PolicySection[] = [
  {
    title: 'Qué es este servicio',
    content: (
      <p>
        GeoClick! entrega una evaluación preliminar de un área de Chile continental a partir de imágenes satelitales y datos climáticos
        abiertos. Describe lo que ocurrió y cómo es el área; no calcula probabilidades ni pronósticos. Esta versión es el prototipo de
        un Proyecto de Título:{' '}
        {isMockData
          ? 'esta copia funciona con datos de ejemplo y pagos simulados, y cada pantalla lo indica.'
          : 'los resultados se calculan con datos reales, pero los pagos son simulados y no se cobra dinero real.'}
      </p>
    ),
  },
  {
    title: 'Cómo usar los resultados',
    content: (
      <>
        <p>
          Los resultados orientan una primera mirada y no reemplazan un estudio firmado por profesionales ni sirven para diseñar obras.
          Cada reporte declara sus límites:
        </p>
        <ul className="list-disc pl-5">
          <li>La nieve húmeda y el suelo saturado pueden parecer agua en el radar.</li>
          <li>Loteos, caminos o canteras pueden parecer cicatrices; la cosecha forestal puede parecer quema.</li>
          <li>El mar, los estuarios y las planicies de marea se excluyen del análisis de inundaciones.</li>
          <li>El reanálisis climático tiene celdas de 10 a 25 km y subestima los extremos locales.</li>
          <li>Los períodos de retorno calculados con menos de 30 años de registro son extrapolaciones.</li>
        </ul>
      </>
    ),
  },
  {
    title: 'Créditos y pagos',
    content: (
      <p>
        Los créditos se compran por adelantado y no vencen. Cada consulta reserva su costo y, al terminar, cobra solo lo que se entregó:
        lo que no se pudo entregar vuelve al saldo. Un área ya calculada en las últimas 24 horas se entrega desde la caché al mismo precio. Los pagos se hacen con
        Flow (tarjeta) o Khipu (transferencia); los créditos se cargan solo cuando la pasarela confirma el pago, y una orden sin pagar en
        15 minutos se anula.
      </p>
    ),
  },
  {
    title: 'Conservación de los resultados',
    content: (
      <p>
        Los mapas, los archivos (GeoTIFF y CSV) y el reporte PDF de cada consulta se guardan 24 horas desde que termina; después se
        borran. Descárgalos dentro de ese plazo: la consulta te indica hasta cuándo. Las cifras y tablas de cada producto se guardan
        siempre y siguen en tu historial, y puedes repetir una consulta vencida para tener de nuevo sus mapas, pagando sus créditos.
      </p>
    ),
  },
  {
    title: 'Datos personales',
    content: (
      <p>
        Para la cuenta guardamos tu nombre, tu correo y, en las organizaciones, su nombre y RUT. Tus consultas, sus áreas y tus
        movimientos de créditos quedan en tu historial y solo los ves tú; en una organización, su administrador ve los créditos de su
        equipo. Si usas «Mi ubicación», tus coordenadas se usan solo en tu navegador para centrar el mapa. Tratamos estos datos según la
        legislación chilena de protección de datos personales y no los compartimos con terceros.
      </p>
    ),
  },
  {
    title: 'Fuentes y licencias',
    content: (
      <p>
        Los productos se calculan con datos Copernicus Sentinel-1 y Sentinel-2 (ESA), Copernicus DEM GLO-30, ESA WorldCover, JRC Global
        Surface Water, ERA5-Land vía Open-Meteo y NASA POWER, y con los registros de incendios de CONAF y del archivo de cicatrices de
        Datos para Resiliencia. Cada reporte cita las fuentes de lo que entrega. El buscador de lugares usa la división
        político-administrativa (regiones, provincias y comunas) y las masas lacustres de los mapas vectoriales de la Biblioteca
        del Congreso Nacional de Chile, de carácter referencial.
      </p>
    ),
  },
  {
    title: 'Cambios',
    content: <p>Si estas políticas cambian, lo diremos en esta página y, si el cambio te afecta, por correo.</p>,
  },
]

export function PoliciesPage() {
  return (
    <div className="mx-auto flex w-full max-w-[1240px] flex-1 flex-col gap-12 px-5 py-14 sm:px-8 lg:grid lg:grid-cols-[5fr_7fr] lg:gap-14">
      <title>Políticas de uso · GeoClick!</title>
      <div className="flex flex-col gap-5 lg:sticky lg:top-10 lg:self-start">
        <h1 className="text-[clamp(2.25rem,4vw,3.5rem)] font-semibold leading-[1.02] tracking-[-0.03em] text-ink">Políticas de uso</h1>
        <p className="max-w-md text-lg leading-relaxed text-ink">Qué es GeoClick!, cómo leer sus resultados y qué hacemos con tus datos.</p>
      </div>

      <div className="flex flex-col gap-10">
        {SECTIONS.map(({ title, content }) => (
          <section key={title} aria-labelledby={`politica-${title}`} className="flex flex-col gap-3">
            <h2 id={`politica-${title}`} className="text-xl font-semibold text-ink">
              {title}
            </h2>
            <div className="flex max-w-[42rem] flex-col gap-3 text-base leading-relaxed text-ink">{content}</div>
          </section>
        ))}
      </div>
    </div>
  )
}
