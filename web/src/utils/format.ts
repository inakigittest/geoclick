/** Chilean number formats: dot for thousands, comma for decimals. */
const integer = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 0 })
const oneDecimal = new Intl.NumberFormat('es-CL', { minimumFractionDigits: 1, maximumFractionDigits: 1 })

export function formatCredits(value: number): string {
  return `${integer.format(value)} ${Math.abs(value) === 1 ? 'crédito' : 'créditos'}`
}

export function formatClp(value: number): string {
  return `$${integer.format(value)}`
}

export function formatKm2(value: number): string {
  return `${oneDecimal.format(value)} km²`
}

export function formatInteger(value: number): string {
  return integer.format(value)
}

/** A return period as the notebook writes it: beyond the fitted 2 to 100 years it gives no figure. */
export function formatReturnPeriod(years: number): string {
  if (years > 100) return 'más de 100 años'
  if (years < 2) return 'menos de 2 años'
  return `${formatInteger(years)} años`
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** A query's id as people read it: the first 8 characters of a UUID (links keep the whole id). */
export function formatQueryId(id: string): string {
  return UUID.test(id) ? id.slice(0, 8) : id
}
