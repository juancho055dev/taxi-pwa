import { supabase } from '../lib/supabase'

export type AppRole = 'passenger' | 'driver_pending' | 'driver' | 'admin'
export type DriverStatus = 'none' | 'pending_review' | 'approved' | 'suspended' | 'rejected'

export interface UserProfileRole {
  id: string
  role: AppRole
  driver_status: DriverStatus
  full_name: string | null
  phone: string | null
}

export async function getMyProfileRole(): Promise<UserProfileRole | null> {
  try {
    const { data: auth, error: authError } = await supabase.auth.getUser()
    if (authError) {
      console.error('[roleService getUser]', authError)
      return null
    }

    const uid = auth.user?.id
    if (!uid) return null

    const { data, error } = await supabase
      .from('profiles')
      .select('id, role, driver_status, full_name, phone')
      .eq('id', uid)
      .maybeSingle()

    if (error || !data) {
      if (error) console.error('[roleService getProfile]', error)
      return null
    }

    return data as UserProfileRole
  } catch (err) {
    console.error('[roleService getMyProfileRole]', err)
    return null
  }
}

/** Solo actualiza datos propios permitidos por RLS (nunca toca role/driver_status desde el cliente) */
export async function applyForDriverRole(params: {
  fullName: string
  phone: string
}): Promise<boolean> {
  try {
    const { data: auth, error: authError } = await supabase.auth.getUser()
    if (authError) {
      console.error('[roleService applyForDriverRole auth]', authError)
      return false
    }

    const uid = auth.user?.id
    if (!uid) return false

    const { error } = await supabase
      .from('profiles')
      .update({
        full_name: params.fullName.trim(),
        phone: params.phone.trim(),
        updated_at: new Date().toISOString()
      })
      .eq('id', uid)

    if (error) {
      console.error('[roleService applyForDriverRole update]', error)
      return false
    }

    return true
  } catch (err) {
    console.error('[roleService applyForDriverRole]', err)
    return false
  }
}

/** Solo para el panel admin: delega la transición de rol/estado a la RPC del servidor */
export async function setDriverApproval(userId: string, approved: boolean): Promise<boolean> {
  try {
    const { error } = await supabase.rpc('review_driver_profile', {
      target_user_id: userId,
      decision: approved ? 'approved' : 'suspended'
    })

    if (error) {
      console.error('[roleService setDriverApproval]', error)
      return false
    }

    return true
  } catch (err) {
    console.error('[roleService setDriverApproval]', err)
    return false
  }
}