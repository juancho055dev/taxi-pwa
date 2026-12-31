export type RideCategory = 'moto' | 'go' | 'plus'

export interface RideRecord {
  id: string
  category: RideCategory
  status: 'searching' | 'accepted' | 'arrived' | 'in_progress' | 'completed' | 'cancelled'
  pickup_address: string
  dropoff_address: string
  distance_km: number
  duration_min: number
  price_usd: number
  payment_method: string
  coupon_code?: string | null
  pin_code?: string
  driver_id?: string | null
  created_at?: string
}