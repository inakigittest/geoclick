import type { ProductResult } from './types'

/**
 * The table a product downloads as CSV (Resultado, "Descargar tabla"), built from its figures. The
 * same in both data sources: the mock's results and the API's (step 4.6).
 */

export function csv(rows: (string | number)[][]): string {
  return '﻿' + rows.map((row) => row.map((cell) => (/[",\n]/.test(String(cell)) ? `"${cell}"` : cell)).join(',')).join('\n')
}

export function tableFor(result: ProductResult): { fileName: string; rows: (string | number)[][] } | null {
  const data = result.data
  if (!data) return null
  switch (data.kind) {
    case 'terreno':
      return {
        fileName: 'terreno_resumen.csv',
        rows: [
          ['indicador', 'valor', 'unidad'],
          ['elevacion_minima', data.elevationM.min, 'm'],
          ['elevacion_mediana', data.elevationM.median, 'm'],
          ['elevacion_maxima', data.elevationM.max, 'm'],
          ['pendiente_mediana', data.slopeMedianDeg, 'grados'],
          ...data.slopeClasses.map((c) => [`pendiente ${c.label}`, c.km2, 'km2']),
        ],
      }
    case 'cobertura':
      return { fileName: 'cobertura.csv', rows: [['clase', 'km2'], ...data.classes.map((c) => [c.code, c.km2])] }
    case 'serie_mensual':
      return {
        fileName: data.unit === 'mm' ? 'precipitacion_mensual.csv' : 'temperatura_mensual.csv',
        rows: [['mes', data.unit === 'mm' ? 'precipitacion_mm' : 'temperatura_media_c'], ...data.months.map((m) => [m.month, m.value])],
      }
    case 'clima_historico':
      return { fileName: 'periodos_retorno.csv', rows: [['periodo_retorno_anios', 'lluvia_diaria_mm'], ...data.returnPeriods.map((r) => [r.years, r.mm])] }
    case 'inundaciones':
      return {
        fileName: 'eventos_inundacion.csv',
        rows: [['fecha', 'km2', 'altura_sobre_rio_m'], ...data.events.map((e) => [e.date, e.km2, e.heightAboveRiverM])],
      }
    case 'comparacion_ndvi':
      return {
        fileName: 'comparacion_ndvi.csv',
        rows: [
          ['escena', 'fecha', 'ndvi_medio'],
          ['anterior', data.before.date, data.before.mean],
          ['posterior', data.after.date, data.after.mean],
          [],
          ['cambio', 'km2', ''],
          ['perdida_ndvi_mayor_0_1', data.lossKm2, ''],
          ['ganancia_ndvi_mayor_0_1', data.gainKm2, ''],
        ],
      }
    case 'temporadas':
      return {
        fileName: result.product === 'ALUV' ? 'cicatrices_por_temporada.csv' : 'quemas_por_temporada.csv',
        rows: [['temporada', 'ha'], ...data.seasons.map((s) => [`${s.from}-${s.to}`, s.ha])],
      }
  }
}

/** The product's table as a CSV file in memory, or null when the product has no figures. */
export function productTableFile(result: ProductResult): { url: string; fileName: string } | null {
  const table = tableFor(result)
  if (!table) return null
  return { url: URL.createObjectURL(new Blob([csv(table.rows)], { type: 'text/csv;charset=utf-8' })), fileName: table.fileName }
}
