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

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** A query's id as people read it: the first 8 characters of a UUID (links keep the whole id). */
export function formatQueryId(id: string): string {
  return UUID.test(id) ? id.slice(0, 8) : id
}
