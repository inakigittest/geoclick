import { normalizeRut } from './rut'
import type { AccountType, UserType } from './types'

/** Supabase Auth's minimum is configurable; GeoClick! asks for 8. */
export const MIN_PASSWORD_LENGTH = 8

export interface SignUpInput {
  accountType: AccountType
  userType: UserType
  name: string
  email: string
  password: string
  organizationName?: string
  rut?: string
}

export type SignUpField = 'name' | 'email' | 'password' | 'organizationName' | 'rut'

export interface SignUpIssue {
  field: SignUpField
  message: string
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

/** CU-01 step 4: what the form and the API both check before any payment. */
export function validateSignUp(input: SignUpInput): SignUpIssue[] {
  const issues: SignUpIssue[] = []
  if (input.name.trim().length < 2) issues.push({ field: 'name', message: 'Escribe tu nombre.' })
  if (!EMAIL.test(input.email.trim())) issues.push({ field: 'email', message: 'Escribe un correo válido, como nombre@dominio.cl.' })
  if (input.password.length < MIN_PASSWORD_LENGTH) {
    issues.push({ field: 'password', message: `La contraseña necesita al menos ${MIN_PASSWORD_LENGTH} caracteres.` })
  }
  if (input.accountType === 'organizacion') {
    if (!input.organizationName || input.organizationName.trim().length < 2) {
      issues.push({ field: 'organizationName', message: 'Escribe el nombre de la organización.' })
    }
    // CU-14: only organisations are asked for a RUT.
    if (!input.rut || !normalizeRut(input.rut)) {
      issues.push({ field: 'rut', message: 'El RUT no es válido. Revisa el número y el dígito verificador.' })
    }
  }
  return issues
}

/** The sign-up rule, also for a new password chosen after a reset; null when it passes. */
export function passwordIssue(password: string): string | null {
  return password.length < MIN_PASSWORD_LENGTH ? `La contraseña necesita al menos ${MIN_PASSWORD_LENGTH} caracteres.` : null
}
