import { supabase } from '../lib/supabase'

export type StandingRole = 'driver' | 'passenger'
export type StandingTier = 'peligro' | 'bronce' | 'plata' | 'oro' | 'embajador'

export type CancelReasonCode =
  | 'passenger_late'
  | 'passenger_no_show'
  | 'driver_fault'
  | 'no_fault_delay'
  | 'safety_issue'

export interface CancelPolicyResult {
  reason: CancelReasonCode
  title: string
  description: string
  isFault: boolean
  feeUsd: number
  pointsDelta: number
  severity: 'ok' | 'warning' | 'danger'
}

export interface UserStanding {
  user_id: string
  role: StandingRole
  points: number
  tier: StandingTier
  acceptance_rate: number
  completion_rate: number
  excellent_rate: number
  pos_rate: number
  cancellation_strikes: number
}

export const PENDING_CANCEL_FEE_KEY = 'rumbbo_pending_cancel_fee_usd'

export const TIER_BENEFITS: Record<
  StandingTier,
  {
    label: string
    commissionDiscountPct: number
    priorityBoost: boolean
    badgeColor: string
  }
> = {
  peligro: {
    label: 'Peligro',
    commissionDiscountPct: 0,
    priorityBoost: false,
    badgeColor: 'bg-amber-100 text-amber-900 border-amber-300'
  },
  bronce: {
    label: 'Bronce',
    commissionDiscountPct: 0,
    priorityBoost: false,
    badgeColor: 'bg-slate-100 text-slate-800 border-slate-300'
  },
  plata: {
    label: 'Plata',
    commissionDiscountPct: 2,
    priorityBoost: false,
    badgeColor: 'bg-sky-100 text-sky-900 border-sky-300'
  },
  oro: {
    label: 'Oro',
    commissionDiscountPct: 4,
    priorityBoost: true,
    badgeColor: 'bg-yellow-100 text-yellow-900 border-yellow-300'
  },
  embajador: {
    label: 'Embajador de Marca',
    commissionDiscountPct: 6,
    priorityBoost: true,
    badgeColor: 'bg-indigo-100 text-indigo-900 border-indigo-300'
  }
}

export function evaluateCancellationPolicy(params: {
  role: StandingRole
  reason: CancelReasonCode
  elapsedMinutes: number
  driverDistanceKm: number
  baseFareUsd: number
}): CancelPolicyResult {
  const { role, reason, elapsedMinutes, driverDistanceKm, baseFareUsd } = params
  const safeFare = Number.isFinite(baseFareUsd) && baseFareUsd > 0 ? baseFareUsd : 0
  const minFee = Math.max(1.0, Number((safeFare * 0.25).toFixed(2)))

  if (reason === 'safety_issue' || reason === 'no_fault_delay') {
    return {
      reason,
      title: reason === 'safety_issue' ? 'Reporte de seguridad' : 'Retraso prolongado del chofer',
      description: 'Cancelación sin cargo ni penalización de puntos.',
      isFault: false,
      feeUsd: 0,
      pointsDelta: 0,
      severity: 'ok'
    }
  }

  if (role === 'passenger') {
    if (reason === 'passenger_no_show') {
      return {
        reason,
        title: 'Pasajero no se presentó',
        description: 'Se aplica cargo por espera y resta puntos de reputación.',
        isFault: true,
        feeUsd: Math.min(5.0, Math.max(2.0, minFee)),
        pointsDelta: -18,
        severity: 'danger'
      }
    }

    const isLate = elapsedMinutes >= 3 || driverDistanceKm <= 0.6
    if (!isLate) {
      return {
        reason: 'passenger_late',
        title: 'Cancelación temprana',
        description: 'Aún estás dentro de la ventana de cortesía.',
        isFault: false,
        feeUsd: 0,
        pointsDelta: 0,
        severity: 'ok'
      }
    }

    return {
      reason: 'passenger_late',
      title: 'Cancelación tardía',
      description: 'El chofer ya iba en camino; se suma cargo al próximo viaje.',
      isFault: true,
      feeUsd: minFee,
      pointsDelta: -10,
      severity: 'warning'
    }
  }

  return {
    reason: 'driver_fault',
    title: 'Cancelación imputable al chofer',
    description: 'Baja tu tasa de completación y resta puntos para beneficios de nivel.',
    isFault: true,
    feeUsd: 0,
    pointsDelta: -12,
    severity: 'danger'
  }
}

function normalizeStandingResponse(data: unknown): UserStanding | null {
  if (!data) return null
  if (Array.isArray(data)) return (data[0] as UserStanding) ?? null
  return data as UserStanding
}

export async function applyCancellationStanding(params: {
  userId: string
  role: StandingRole
  rideId: string | null
  policy: CancelPolicyResult
}): Promise<UserStanding | null> {
  const eventType =
    params.policy.reason === 'passenger_no_show'
      ? 'cancel_passenger_no_show'
      : params.policy.reason === 'passenger_late' && params.policy.isFault
        ? 'cancel_passenger_late'
        : params.policy.reason === 'driver_fault'
          ? 'cancel_driver_fault'
          : 'cancel_no_fault'

  const { data, error } = await supabase.rpc('apply_standing_event', {
    p_user_id: params.userId,
    p_role: params.role,
    p_ride_id: params.rideId,
    p_event_type: eventType,
    p_points_delta: params.policy.pointsDelta,
    p_fee_usd: params.policy.feeUsd,
    p_reason: params.policy.title
  })

  if (error) return null
  return normalizeStandingResponse(data)
}

export async function applyRideCompletedStanding(params: {
  userId: string
  role: StandingRole
  rideId: string | null
  isExcellent?: boolean
}): Promise<UserStanding | null> {
  const { data, error } = await supabase.rpc('apply_standing_event', {
    p_user_id: params.userId,
    p_role: params.role,
    p_ride_id: params.rideId,
    p_event_type: params.isExcellent ? 'excellent_rating' : 'ride_completed',
    p_points_delta: params.isExcellent ? 15 : 10,
    p_fee_usd: 0,
    p_reason: params.isExcellent ? 'Viaje completado con calificación excelente' : 'Viaje completado'
  })

  if (error) return null
  return normalizeStandingResponse(data)
}

export function readPendingCancelFeeUsd(): number {
  const raw = Number(localStorage.getItem(PENDING_CANCEL_FEE_KEY) || '0')
  return Number.isFinite(raw) && raw > 0 ? Number(raw.toFixed(2)) : 0
}

export function addPendingCancelFeeUsd(feeUsd: number): number {
  if (!Number.isFinite(feeUsd) || feeUsd <= 0) return readPendingCancelFeeUsd()
  const next = Number((readPendingCancelFeeUsd() + feeUsd).toFixed(2))
  localStorage.setItem(PENDING_CANCEL_FEE_KEY, next.toFixed(2))
  return next
}

export function clearPendingCancelFeeUsd(): void {
  localStorage.removeItem(PENDING_CANCEL_FEE_KEY)
}