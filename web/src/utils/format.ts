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
