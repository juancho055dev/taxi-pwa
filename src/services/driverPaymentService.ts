import { supabase } from '../lib/supabase'
import type { DriverPagoMovilInfo } from '../components/PagoMovilGateModal.vue'

const MANUAL_BCV_KEY = 'rumbbo_manual_bcv_rate'

export interface BcvRateConfig {
  rate: number
  effectiveDate: string // YYYY-MM-DD
  updatedAt: string
  source: 'supabase' | 'local' | 'fallback'
  isStale: boolean
}

const FALLBACK_DRIVER_PAGO_MOVIL: DriverPagoMovilInfo = {
  bank: 'Por asignar',
  phone: '—',
  idNumber: '—',
  holderName: 'Conductor Rumbbo'
}

export async function fetchDriverPagoMovil(driverId?: string | null): Promise<{
  info: DriverPagoMovilInfo
  fromSupabase: boolean
}> {
  try {
    let query = supabase
      .from('driver_payment_profiles')
      .select('driver_id, bank_name, phone, id_number, holder_name')
      .eq('is_active', true)

    if (driverId) {
      query = query.eq('driver_id', driverId)
    }

    const { data, error } = await query
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle()

    if (error || !data) {
      return { info: FALLBACK_DRIVER_PAGO_MOVIL, fromSupabase: false }
    }

    return {
      fromSupabase: true,
      info: {
        bank: String(data.bank_name ?? FALLBACK_DRIVER_PAGO_MOVIL.bank),
        phone: String(data.phone ?? FALLBACK_DRIVER_PAGO_MOVIL.phone),
        idNumber: String(data.id_number ?? FALLBACK_DRIVER_PAGO_MOVIL.idNumber),
        holderName: String(data.holder_name ?? FALLBACK_DRIVER_PAGO_MOVIL.holderName)
      }
    }
  } catch {
    return { info: FALLBACK_DRIVER_PAGO_MOVIL, fromSupabase: false }
  }
}

export function saveManualBcvLocal(rate: number, effectiveDate: string): void {
  localStorage.setItem(
    MANUAL_BCV_KEY,
    JSON.stringify({ rate, effectiveDate, updatedAt: new Date().toISOString() })
  )
}

export async function fetchBcvRateConfig(fallback = 52.0): Promise<BcvRateConfig> {
  const today = new Date().toISOString().slice(0, 10)

  try {
    const { data, error } = await supabase
      .from('app_rates')
      .select('bcv_rate, effective_date, updated_at')
      .eq('id', 'default')
      .maybeSingle()

    if (!error && data && Number(data.bcv_rate) > 0) {
      const rate = Number(data.bcv_rate)
      const effectiveDate = String(data.effective_date ?? today)
      return {
        rate,
        effectiveDate,
        updatedAt: String(data.updated_at ?? new Date().toISOString()),
        source: 'supabase',
        isStale: effectiveDate < today
      }
    }
  } catch {
    // Continúa a caché local
  }

  try {
    const raw = localStorage.getItem(MANUAL_BCV_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as {
        rate?: number
        effectiveDate?: string
        updatedAt?: string
      }
      if (parsed.rate && parsed.rate > 0) {
        const effectiveDate = parsed.effectiveDate ?? today
        return {
          rate: Number(parsed.rate),
          effectiveDate,
          updatedAt: parsed.updatedAt ?? new Date().toISOString(),
          source: 'local',
          isStale: effectiveDate < today
        }
      }
    }
  } catch {
    // Continúa a fallback
  }

  return {
    rate: fallback,
    effectiveDate: today,
    updatedAt: new Date().toISOString(),
    source: 'fallback',
    isStale: false
  }
}

export async function fetchBcvRate(fallback = 52.0): Promise<number> {
  const cfg = await fetchBcvRateConfig(fallback)
  return cfg.rate
}