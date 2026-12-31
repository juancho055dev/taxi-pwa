import { supabase } from '../lib/supabase'

export type AppRole = 'passenger' | 'driver_pending' | 'driver' | 'admin'
export type DriverStatus = 'none' | 'pending_review' | 'approved' | 'suspended'

export interface UserProfileRole {
  id: string
  role: AppRole
  driver_status: DriverStatus
  full_name: string | null
  phone: string | null
}

export async function getMyProfileRole(): Promise<UserProfileRole | null> {
  const { data: auth } = await supabase.auth.getUser()
  const uid = auth.user?.id
  if (!uid) return null

  const { data, error } = await supabase
    .from('profiles')
    .select('id, role, driver_status, full_name, phone')
    .eq('id', uid)
    .maybeSingle()

  if (error || !data) return null
  return data as UserProfileRole
}

/** Al registrarse o desde perfil: manda a revisión del admin (nunca activa driver directo) */
export async function applyForDriverRole(params: { fullName: string; phone: string }): Promise<boolean> {
  const { data: auth } = await supabase.auth.getUser()
  const uid = auth.user?.id
  if (!uid) return false

  const { error } = await supabase
    .from('profiles')
    .update({
      role: 'driver_pending',
      driver_status: 'pending_review',
      full_name: params.fullName.trim(),
      phone: params.phone.trim(),
      updated_at: new Date().toISOString()
    })
    .eq('id', uid)

  return !error
}

/** Solo para el panel admin */
export async function setDriverApproval(userId: string, approved: boolean): Promise<boolean> {
  const { error } = await supabase
    .from('profiles')
    .update({
      role: approved ? 'driver' : 'passenger',
      driver_status: approved ? 'approved' : 'suspended',
      updated_at: new Date().toISOString()
    })
    .eq('id', userId)

  return !error
}