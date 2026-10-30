/**
 * Chilean RUT (CU-14): the body and its check digit, computed with modulo 11.
 * Accepts any common writing (dots, dash, lower-case k) and returns the
 * canonical form `76.123.456-7`.
 */

function checkDigit(body: string): string {
  let sum = 0
  let factor = 2
  for (let i = body.length - 1; i >= 0; i--) {
    sum += Number(body[i]) * factor
    factor = factor === 7 ? 2 : factor + 1
  }
  const digit = 11 - (sum % 11)
  return digit === 11 ? '0' : digit === 10 ? 'K' : String(digit)
}

/** The canonical RUT, or null if it is not a valid one. */
export function normalizeRut(input: string): string | null {
  const clean = input.replace(/[.\s-]/g, '').toUpperCase()
  const match = /^(\d{7,8})([\dK])$/.exec(clean)
  if (!match) return null
  const [, body, digit] = match
  if (checkDigit(body) !== digit) return null
  return `${Number(body).toLocaleString('es-CL')}-${digit}`
}
