import { supabase } from './supabase'

export type UserRole = 'passenger' | 'driver' | 'admin'
export type DriverStatus = 'none' | 'pending' | 'approved' | 'rejected'

export interface ProfileSummary {
  id: string
  full_name: string | null
  phone: string | null
  role: UserRole
  driver_status: DriverStatus
  vehicle_model: string | null
  vehicle_plate: string | null
  vehicle_color: string | null
}

export function getSafeAppRedirectUrl(path = '/'): string {
  const origin = window.location.origin.replace(/\/+$/, '')
  const cleanPath = path.startsWith('/') ? path : `/${path}`
  return `${origin}${cleanPath}`
}

export function toFriendlyAuthMessage(error: unknown, fallback: string): string {
  console.error('[Rumbbo Auth]', error)

  const message =
    typeof error === 'object' && error !== null && 'message' in error
      ? String((error as { message?: unknown }).message ?? '').toLowerCase()
      : ''

  if (message.includes('already registered') || message.includes('user already')) {
    return 'Este correo ya está registrado. Intenta iniciar sesión.'
  }
  if (message.includes('invalid login credentials')) {
    return 'Correo o contraseña incorrectos.'
  }
  if (message.includes('email not confirmed')) {
    return 'Confirma tu correo electrónico antes de entrar.'
  }
  if (message.includes('password')) {
    return 'La contraseña debe tener al menos 6 caracteres.'
  }
  if (message.includes('redirect') || message.includes('path')) {
    return 'No se pudo validar el enlace de acceso. Intenta nuevamente.'
  }

  return fallback
}

export async function getMyProfile(userId: string): Promise<ProfileSummary | null> {
  const { data, error } = await supabase
    .from('profiles')
    .select('id, full_name, phone, role, driver_status, vehicle_model, vehicle_plate, vehicle_color')
    .eq('id', userId)
    .maybeSingle<ProfileSummary>()

  if (error) {
    console.error('[Rumbbo Profile]', error)
    return null
  }

  return data
}