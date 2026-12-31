export type CarCategory = 'go' | 'plus' | 'max'
export type DriverTier = 'bronze' | 'silver' | 'gold'
export type TariffMode = 'auto' | 'manual'

export const MAX_PASSENGERS_PER_RIDE = 3
export const MAX_LUGGAGE_PER_RIDE = 2
export const ADMIN_TARIFF_STORAGE_KEY = 'rumbbo_admin_tariff_config'

export interface CarTariff {
  id: CarCategory
  name: string
  modelLabel: string
  maxPassengers: number
  maxLuggage: number
  eta: string
  baseUsd: number
  minFareUsd: number
  perKmUsd: number
  perMinUsd: number
  variableCostEstUsd: number
}

export interface AdminTariffConfig {
  mode: TariffMode
  multiplier: number // 1.00 normal | 1.15 alta demanda | 1.25 feriado/pico
  commissionPct: number // 22 Bronce/Plata | 20 Oro (base CSV)
  driverTier: DriverTier
  dailyRidesVolume: number
  intercityFactor: number
}

export interface FareQuote {
  category: CarCategory
  distanceKm: number
  durationMin: number
  maxPassengers: number
  maxLuggage: number
  rawFareUsd: number
  afterTrafficUsd: number
  discountUsd: number
  finalUsd: number
  commissionPct: number
  commissionUsd: number
  driverPayoutUsd: number
  variableCostEstUsd: number
  marginUsd: number
  effectivePerKm: number
  isIntercity: boolean
  multiplierApplied: number
}

export const DEFAULT_ADMIN_TARIFF_CONFIG: AdminTariffConfig = {
  mode: 'manual',
  multiplier: 1.0,
  commissionPct: 22,
  driverTier: 'silver',
  dailyRidesVolume: 0,
  intercityFactor: 1.15
}

export const DRIVER_COMMISSION_PCT: Record<DriverTier, number> = {
  bronze: 22,
  silver: 22,
  gold: 20
}

export const CAR_TARIFFS: Record<CarCategory, CarTariff> = {
  go: {
    id: 'go',
    name: 'Rumbbo Go',
    modelLabel: 'Eco · Máx. 3 pas. · 2 maletas',
    maxPassengers: MAX_PASSENGERS_PER_RIDE,
    maxLuggage: MAX_LUGGAGE_PER_RIDE,
    eta: '3 min',
    baseUsd: 0.8,
    minFareUsd: 3.5,
    perKmUsd: 0.65,
    perMinUsd: 0.05,
    variableCostEstUsd: 0.3
  },
  plus: {
    id: 'plus',
    name: 'Rumbbo Plus',
    modelLabel: 'Sedán · Máx. 3 pas. · 2 maletas',
    maxPassengers: MAX_PASSENGERS_PER_RIDE,
    maxLuggage: MAX_LUGGAGE_PER_RIDE,
    eta: '5 min',
    baseUsd: 1.0,
    minFareUsd: 4.5,
    perKmUsd: 0.85,
    perMinUsd: 0.07,
    variableCostEstUsd: 0.4
  },
  max: {
    id: 'max',
    name: 'Rumbbo Max',
    modelLabel: 'SUV · Máx. 3 pas. · 2 maletas',
    maxPassengers: MAX_PASSENGERS_PER_RIDE,
    maxLuggage: MAX_LUGGAGE_PER_RIDE,
    eta: '7 min',
    baseUsd: 1.25,
    minFareUsd: 5.75,
    perKmUsd: 1.05,
    perMinUsd: 0.09,
    variableCostEstUsd: 0.5
  }
}

export const CAR_CATEGORY_ORDER: CarCategory[] = ['go', 'plus', 'max']

export function roundToQuarter(value: number): number {
  return Math.round(value / 0.25) * 0.25
}

export function loadAdminTariffConfig(): AdminTariffConfig {
  try {
    const raw = localStorage.getItem(ADMIN_TARIFF_STORAGE_KEY)
    if (!raw) return { ...DEFAULT_ADMIN_TARIFF_CONFIG }
    const parsed = JSON.parse(raw) as Partial<AdminTariffConfig>
    const driverTier: DriverTier =
      parsed.driverTier === 'bronze' || parsed.driverTier === 'gold' ? parsed.driverTier : 'silver'
    const commissionPct =
      typeof parsed.commissionPct === 'number' && parsed.commissionPct > 0
        ? parsed.commissionPct
        : DRIVER_COMMISSION_PCT[driverTier]
    return {
      mode: parsed.mode === 'auto' ? 'auto' : 'manual',
      multiplier:
        typeof parsed.multiplier === 'number' && parsed.multiplier >= 1
          ? parsed.multiplier
          : DEFAULT_ADMIN_TARIFF_CONFIG.multiplier,
      commissionPct,
      driverTier,
      dailyRidesVolume:
        typeof parsed.dailyRidesVolume === 'number' && parsed.dailyRidesVolume >= 0
          ? parsed.dailyRidesVolume
          : 0,
      intercityFactor:
        typeof parsed.intercityFactor === 'number' && parsed.intercityFactor >= 1
          ? parsed.intercityFactor
          : DEFAULT_ADMIN_TARIFF_CONFIG.intercityFactor
    }
  } catch {
    return { ...DEFAULT_ADMIN_TARIFF_CONFIG }
  }
}

export function saveAdminTariffConfig(config: AdminTariffConfig): void {
  localStorage.setItem(ADMIN_TARIFF_STORAGE_KEY, JSON.stringify(config))
}

export function resolveMultiplier(config: AdminTariffConfig): number {
  if (config.mode === 'manual') return config.multiplier
  if (config.dailyRidesVolume >= 80) return 1.25
  if (config.dailyRidesVolume >= 35) return 1.15
  return 1.0
}

export function calculateCarFare(params: {
  category: CarCategory
  distanceKm: number
  durationMin: number
  config?: AdminTariffConfig
  promoDiscountUsd?: number
}): FareQuote {
  const cfg = params.config ?? loadAdminTariffConfig()
  const tariff = CAR_TARIFFS[params.category]
  const safeKm = Math.max(0, params.distanceKm)
  const safeMin = Math.max(0, params.durationMin)

  const baseMult = resolveMultiplier(cfg)
  const isIntercity = safeKm > 35
  const multiplierApplied = isIntercity ? baseMult * cfg.intercityFactor : baseMult

  const rawFareUsd = Math.max(
    tariff.minFareUsd,
    (tariff.baseUsd + safeKm * tariff.perKmUsd + safeMin * tariff.perMinUsd) * multiplierApplied
  )

  const afterTrafficUsd = roundToQuarter(rawFareUsd)
  const floorUsd = roundToQuarter(tariff.minFareUsd * 0.85)
  const requestedDiscount = Math.max(0, params.promoDiscountUsd ?? 0)
  const finalUsd = Math.max(floorUsd, roundToQuarter(afterTrafficUsd - requestedDiscount))
  const discountUsd = Math.max(0, Math.round((afterTrafficUsd - finalUsd) * 100) / 100)

  const commissionPct = cfg.commissionPct
  const commissionUsd = Math.round(finalUsd * (commissionPct / 100) * 100) / 100
  const driverPayoutUsd = Math.round((finalUsd - commissionUsd) * 100) / 100
  const variableCostEstUsd = tariff.variableCostEstUsd
  const marginUsd = Math.round((commissionUsd - variableCostEstUsd) * 100) / 100

  return {
    category: params.category,
    distanceKm: safeKm,
    durationMin: safeMin,
    maxPassengers: tariff.maxPassengers,
    maxLuggage: tariff.maxLuggage,
    rawFareUsd,
    afterTrafficUsd,
    discountUsd,
    finalUsd,
    commissionPct,
    commissionUsd,
    driverPayoutUsd,
    variableCostEstUsd,
    marginUsd,
    effectivePerKm: tariff.perKmUsd,
    isIntercity,
    multiplierApplied
  }
}