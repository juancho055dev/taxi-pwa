import { ref } from 'vue'
import { supabase } from '../lib/supabase'
import {
  readPendingCancelFeeUsd,
  clearPendingCancelFeeUsd
} from '../services/standingService'
import { MAX_LUGGAGE_PER_RIDE, MAX_PASSENGERS_PER_RIDE } from '../services/pricingService'
import type {
  PagoMovilConfirmPayload,
  DriverPagoMovilInfo
} from '../components/PagoMovilGateModal.vue'

export const RUMMBO_DRAFT_KEY = 'rumbbo_ride_draft'
const DAILY_SHORTCUTS_KEY = 'rumbbo_daily_shortcuts'
const DEMAND_ALERTS_KEY = 'rumbbo_demand_alerts'
const HIGH_DEMAND_THRESHOLD = 5

export function usePassengerRideFlow() {
  const pendingCancelFeeUsd = ref<number>(readPendingCancelFeeUsd())
  const isSubmittingRide = ref(false)

  const syncPendingFee = () => {
    pendingCancelFeeUsd.value = readPendingCancelFeeUsd()
  }

  const getTodayKey = () => new Date().toISOString().slice(0, 10)

  const bumpRouteUsage = (
    label: string,
    originCoords: [number, number],
    destCoords: [number, number]
  ) => {
    try {
      const today = getTodayKey()
      const raw = localStorage.getItem(DAILY_SHORTCUTS_KEY)
      const parsed = raw
        ? (JSON.parse(raw) as {
            day: string
            items: Array<{
              id?: string
              shortLabel?: string
              label: string
              count: number
              originCoords: [number, number]
              destCoords: [number, number]
            }>
          })
        : null
      const items = parsed?.day === today && Array.isArray(parsed.items) ? parsed.items : []

      const existing = items.find((i) => i.label === label)
      const nextCount = existing ? existing.count + 1 : 1
      if (existing) {
        existing.count = nextCount
        existing.originCoords = originCoords
        existing.destCoords = destCoords
      } else {
        items.push({
          id: `${Date.now()}`,
          shortLabel: label.split(',')[0].slice(0, 14),
          label,
          originCoords,
          destCoords,
          count: 1
        })
      }
      localStorage.setItem(DAILY_SHORTCUTS_KEY, JSON.stringify({ day: today, items }))

      if (nextCount >= HIGH_DEMAND_THRESHOLD) {
        const rawAlerts = localStorage.getItem(DEMAND_ALERTS_KEY)
        const alerts = rawAlerts ? JSON.parse(rawAlerts) : []
        alerts.unshift({
          id: `${Date.now()}`,
          day: today,
          label,
          coords: destCoords,
          count: nextCount,
          level: 'alta_demanda',
          createdAt: Date.now()
        })
        localStorage.setItem(DEMAND_ALERTS_KEY, JSON.stringify(alerts.slice(0, 30)))
      }
    } catch {
      // Silencioso
    }
  }

  const createRideDraftAndNavigate = async (params: {
    originLabel: string
    originCoords: [number, number]
    pickupNote: string
    destinationLabel: string
    destinationCoords: [number, number]
    dropoffNote: string
    categoryId: string
    maxPassengers: number
    maxLuggage: number
    quote: {
      baseFareUsd: number
      finalUsd: number
      commissionPct: number
      commissionUsd: number
      driverPayoutUsd: number
      variableCostEstUsd: number
      marginUsd: number
      multiplierApplied: number
      effectivePerKm: number
      isIntercity: boolean
      distanceKm: number
      durationMin: number
    }
    paymentMethod: string
    paymentMeta?: PagoMovilConfirmPayload
    driverPagoMovil?: DriverPagoMovilInfo | null
  }) => {
    isSubmittingRide.value = true
    bumpRouteUsage(params.destinationLabel, params.originCoords, params.destinationCoords)

    const cancelFeeApplied = pendingCancelFeeUsd.value
    let rideId: string | null = null

    try {
      const { data: authData } = await supabase.auth.getUser()
      const { data, error } = await supabase.rpc('record_ride_and_learn', {
        p_passenger_id: authData.user?.id ?? null,
        p_pickup_lat: params.originCoords[1],
        p_pickup_lng: params.originCoords[0],
        p_pickup_label: params.originLabel,
        p_pickup_note: params.pickupNote || null,
        p_dropoff_lat: params.destinationCoords[1],
        p_dropoff_lng: params.destinationCoords[0],
        p_dropoff_label: params.destinationLabel,
        p_dropoff_note: params.dropoffNote || null,
        p_distance_km: params.quote.distanceKm,
        p_duration_min: Math.round(params.quote.durationMin),
        p_threshold_meters: 90
      })
      if (!error && data) rideId = String(data)
    } catch {
      // Fallback local
    }

    const draft = {
      rideId,
      originLabel: params.originLabel,
      originCoords: params.originCoords,
      pickupNote: params.pickupNote,
      destinationLabel: params.destinationLabel,
      destinationCoords: params.destinationCoords,
      dropoffNote: params.dropoffNote,
      category: params.categoryId,
      maxPassengers: Math.min(params.maxPassengers, MAX_PASSENGERS_PER_RIDE),
      maxLuggage: Math.min(params.maxLuggage, MAX_LUGGAGE_PER_RIDE),
      baseFareUsd: params.quote.baseFareUsd,
      cancelFeeUsd: cancelFeeApplied,
      fareUsd: params.quote.finalUsd,
      commissionPct: params.quote.commissionPct,
      commissionUsd: params.quote.commissionUsd,
      driverPayoutUsd: params.quote.driverPayoutUsd,
      variableCostEstUsd: params.quote.variableCostEstUsd,
      marginUsd: params.quote.marginUsd,
      multiplierApplied: params.quote.multiplierApplied,
      effectivePerKm: params.quote.effectivePerKm,
      isIntercity: params.quote.isIntercity,
      distanceKm: params.quote.distanceKm,
      durationMin: params.quote.durationMin,
      paymentMethod: params.paymentMethod,
      paymentStatus: params.paymentMeta ? 'paid_pending_verification' : 'unpaid',
      paymentReference: params.paymentMeta?.reference ?? null,
      paymentReceiptName: params.paymentMeta?.receiptName ?? null,
      paymentReceiptPreviewUrl: params.paymentMeta?.receiptPreviewUrl ?? null,
      driverPagoMovil: params.paymentMeta ? params.driverPagoMovil ?? null : null,
      createdAt: Date.now()
    }

    sessionStorage.setItem(RUMMBO_DRAFT_KEY, JSON.stringify(draft))

    if (cancelFeeApplied > 0) {
      clearPendingCancelFeeUsd()
      pendingCancelFeeUsd.value = 0
    }

    isSubmittingRide.value = false
  }

  return {
    pendingCancelFeeUsd,
    isSubmittingRide,
    syncPendingFee,
    createRideDraftAndNavigate
  }
}